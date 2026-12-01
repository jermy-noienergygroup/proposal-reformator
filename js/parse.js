// Reads a proposal PDF made by the current proposal tool and turns it into data.
// Works in the browser and in Node: pass in a loaded pdf.js document.
//
// The parser reads text only (the old headings are pictures). It finds each
// page by what is on it, not by page number, so proposals with extra fixture
// or terms pages still work. Any page it does not recognise is kept as plain
// text under "Additional information", so nothing is silently dropped.

const HEADER_MIN_Y = 715; // repeated company address in the top right
const FOOTER_MAX_Y = 35; // "Proposal: ... Page x of y"

export async function readPdfPages(pdfDoc) {
  const pages = [];
  for (let n = 1; n <= pdfDoc.numPages; n++) {
    const page = await pdfDoc.getPage(n);
    const tc = await page.getTextContent();
    const items = tc.items
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: it.width,
        size: Math.round(Math.abs(it.transform[3]) || it.height),
      }));
    pages.push({ n, items });
  }
  return pages;
}

// ---------- line building ----------

function buildLines(items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < 2.5);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    l.cells = [];
    for (const it of l.items) {
      const prev = l.cells[l.cells.length - 1];
      const gap = prev ? it.x - prev.x2 : Infinity;
      if (prev && gap < Math.max(8, it.size * 0.9)) {
        const space = gap > it.size * 0.15 && !/^[:,.;)]/.test(it.str) && !/\s$/.test(prev.str) ? ' ' : '';
        prev.str += space + it.str;
        prev.x2 = it.x + it.w;
        prev.size = Math.max(prev.size, it.size);
      } else {
        l.cells.push({ str: it.str, x: it.x, x2: it.x + it.w, y: it.y, size: it.size });
      }
    }
    for (const c of l.cells) c.str = c.str.replace(/\s+/g, ' ').trim();
    l.text = l.cells.map((c) => c.str).join('  ');
    l.size = Math.max(...l.cells.map((c) => c.size));
  }
  return lines;
}

function bodyLines(page) {
  return buildLines(page.items.filter((it) => it.y < HEADER_MIN_Y && it.y > FOOTER_MAX_Y));
}

// Join lines into paragraphs; a bigger vertical gap starts a new paragraph.
function paragraphs(lines) {
  const out = [];
  let cur = null;
  let prevY = null;
  let prevSize = 11;
  for (const l of lines) {
    const gap = prevY == null ? 0 : prevY - l.y;
    if (!cur || gap > prevSize * 1.75) {
      cur = { lines: [l.text], y: l.y };
      out.push(cur);
    } else cur.lines.push(l.text);
    prevY = l.y;
    prevSize = l.size;
  }
  return out.map((p) => p.lines.join(' ').replace(/\s+/g, ' ').trim());
}

const num = (s) => {
  if (s == null) return NaN;
  const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return NaN;
  let v = parseFloat(m[0]);
  if (/\d\s*K\b/i.test(s)) v *= 1000;
  if (/\d\s*M\b/.test(s)) v *= 1e6;
  return v;
};

// ---------- page recognisers ----------

const has = (page, re) => page.items.some((it) => re.test(it.str));

function classify(page) {
  const all = page.items.map((i) => i.str).join(' ');
  if (/Proposal Number:/i.test(all)) return 'letter';
  if (/RETURN ON INVESTMENT/i.test(all)) return 'summary';
  if (/Year Cash Flow|Cum Cash Flow/i.test(all)) return 'cashflow';
  if (/cost to wait/i.test(all)) return 'waiting';
  if (/Costs After Upgrades/i.test(all)) return 'savings';
  if (/General Assumptions/i.test(all)) return 'formulas';
  if (/(Existing|Proposed) Fixtures/i.test(all)) return 'materials';
  if (/terms and conditions|Legally Binding|_{5,}/i.test(all)) return 'terms';
  if (/mercury|future generations/i.test(all)) return 'environment';
  const body = page.items.filter((it) => it.y < HEADER_MIN_Y && it.y > FOOTER_MAX_Y);
  if (body.length <= 4 && /LIGHTING|PROPOSAL/i.test(all)) return 'cover';
  return 'unknown';
}

function parseLetter(page, model) {
  const lines = bodyLines(page);
  const idxNum = lines.findIndex((l) => /Proposal Number:/i.test(l.text));
  const head = lines.slice(0, idxNum);
  model.meta.date = head[0]?.text || '';
  const recip = head.slice(1).map((l) => l.text);
  if (recip.length >= 4) {
    model.meta.customer = { contact: recip[0], company: recip[1], address: recip.slice(2) };
  } else if (recip.length === 3) {
    model.meta.customer = { contact: '', company: recip[0], address: recip.slice(1) };
  } else {
    model.meta.customer = { contact: '', company: recip[0] || '', address: recip.slice(1) };
  }
  model.meta.proposalNumber = lines[idxNum].text.replace(/^.*Proposal Number:\s*/i, '').trim();

  const rest = lines.slice(idxNum + 1);
  const closingIdx = rest.findIndex((l) => /^(warm|kind|best)?\s*regards,?$|^sincerely,?$|^thank you,?$/i.test(l.text.trim()));
  const bodyEnd = closingIdx === -1 ? rest.length : closingIdx;
  const paras = paragraphs(rest.slice(0, bodyEnd));
  let greeting = '';
  if (paras.length && /,$/.test(paras[0]) && paras[0].length < 60) greeting = paras.shift();
  model.letter = {
    greeting,
    paragraphs: paras,
    closing: closingIdx === -1 ? '' : rest[closingIdx].text,
  };
  const sender = closingIdx === -1 ? [] : rest.slice(closingIdx + 1).map((l) => l.text);
  model.meta.sender = {
    name: sender[0] || '',
    lines: sender.slice(1),
    phone: sender.find((s) => /\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.test(s)) || '',
    email: sender.find((s) => /@/.test(s)) || '',
  };
}

// Label/value rows grouped under ALL-CAPS headings; the top row of big
// numbers becomes the highlights.
function parseSummary(page, model) {
  const lines = bodyLines(page);
  const highlights = [];
  const sections = [];
  let cur = null;
  const headIdx = lines.findIndex((l) => l.cells.length === 1 && /^[A-Z0-9 ()&/-]{6,}$/.test(l.text));
  const top = headIdx === -1 ? [] : lines.slice(0, headIdx);
  // highlights: a label cell with a bigger value cell right below it, same x
  const cells = top.flatMap((l) => l.cells);
  for (const c of cells) {
    const below = cells.find((d) => Math.abs(d.x - c.x) < 4 && c.y - d.y > 10 && c.y - d.y < 40 && d.size > c.size);
    if (below && !/^[$\d]/.test(c.str)) highlights.push({ label: c.str, value: below.str, x: c.x, y: c.y });
  }
  highlights.sort((a, b) => b.y - a.y || a.x - b.x);
  for (const l of lines.slice(headIdx === -1 ? 0 : headIdx)) {
    if (l.cells.length === 1 && /^[A-Z0-9 ()&/-]{6,}$/.test(l.text)) {
      cur = { title: l.text, rows: [] };
      sections.push(cur);
    } else if (cur && l.cells.length >= 2) {
      cur.rows.push({ label: l.cells[0].str, value: l.cells.slice(1).map((c) => c.str).join(' ') });
    } else if (cur) {
      cur.rows.push({ label: l.text, value: '' });
    }
  }
  model.summary = { highlights: highlights.map(({ label, value }) => ({ label, value })), sections };
}

function parseCashFlow(page, model) {
  const lines = bodyLines(page);
  const yearLine = lines.find((l) => /^Year$/i.test(l.cells[0]?.str) && l.cells.length > 3);
  const table = { header: [], rows: [] };
  let titleLine = lines.find((l) => /Year Cash Flow/i.test(l.text));
  if (yearLine) {
    table.header = yearLine.cells.slice(1).map((c) => c.str);
    const cols = yearLine.cells.slice(1).map((c) => (c.x + c.x2) / 2);
    for (const l of lines) {
      if (l === yearLine || l.y > yearLine.y || l.cells.length < 3) continue;
      if (!/[a-z]/i.test(l.cells[0].str)) continue;
      const values = cols.map(() => '');
      for (const c of l.cells.slice(1)) {
        const mid = (c.x + c.x2) / 2;
        let best = 0;
        cols.forEach((cx, i) => { if (Math.abs(cx - mid) < Math.abs(cols[best] - mid)) best = i; });
        values[best] = c.str;
      }
      const numeric = values.filter((v) => /^[-$(\d]/.test(v)).length;
      if (numeric >= values.length / 2) table.rows.push({ label: l.cells[0].str, values });
    }
  }
  const cum = table.rows.find((r) => /cum/i.test(r.label));
  const chartTitle = lines.find((l) => /Chart/i.test(l.text));
  model.cashFlow = {
    title: titleLine?.text || 'Cash flow',
    chartTitle: chartTitle?.text || 'Cumulative cash flow',
    ...table,
    chart: cum ? table.header.map((h, i) => ({ label: `Year ${h}`, value: num(cum.values[i]), display: cum.values[i] })) : [],
  };
}

function parseWaiting(page, model) {
  const lines = bodyLines(page);
  const cells = lines.flatMap((l) => l.cells);
  const labels = cells.filter((c) => /^\d+\s*yrs?$/i.test(c.str));
  const values = cells.filter((c) => /^\$[\d,.]+[KM]?$/.test(c.str));
  const points = labels
    .sort((a, b) => a.x - b.x)
    .map((lab) => {
      const mid = (lab.x + lab.x2) / 2;
      const v = values.reduce((best, c) => (!best || Math.abs((c.x + c.x2) / 2 - mid) < Math.abs((best.x + best.x2) / 2 - mid) ? c : best), null);
      return { label: lab.str, value: num(v?.str), display: v?.str || '' };
    });
  const textLines = lines.filter((l) => l.cells.length === 1 && l.text.length > 40);
  model.costOfWaiting = { points, text: paragraphs(textLines).join(' ') };
}

function parseSavings(page, model) {
  const lines = bodyLines(page);
  const cells = lines.flatMap((l) => l.cells);
  const highlights = [];
  for (const c of cells) {
    if (c.size < 14) continue;
    const below = cells.find((d) => d.size < c.size && c.y - d.y > 6 && c.y - d.y < 30 && Math.abs((d.x + d.x2) / 2 - (c.x + c.x2) / 2) < 30);
    if (below) highlights.push({ label: below.str, value: c.str });
  }
  const legend = cells.filter((c) => /Costs? (After|Current)|Current Costs|After Upgrades/i.test(c.str)).sort((a, b) => b.y - a.y).map((c) => c.str);
  const catCells = cells.filter((c) => /Costs?$/i.test(c.str) && !legend.includes(c.str));
  const catY = Math.min(...catCells.map((c) => c.y));
  const cats = catCells.filter((c) => Math.abs(c.y - catY) < 3).sort((a, b) => a.x - b.x);
  const usedHi = new Set(highlights.map((h) => h.value));
  const vals = cells.filter((c) => /^\$[\d,.]+$/.test(c.str) && c.y > catY && !usedHi.has(c.str) && c.size < 14);
  const centers = cats.map((c) => (c.x + c.x2) / 2);
  const groups = cats.map(() => []);
  for (const v of vals) {
    const mid = (v.x + v.x2) / 2;
    let best = 0;
    centers.forEach((cx, i) => { if (Math.abs(cx - mid) < Math.abs(centers[best] - mid)) best = i; });
    groups[best].push(v);
  }
  const categories = cats.map((c, i) => {
    const g = groups[i].sort((a, b) => a.x - b.x);
    return { label: c.str, current: g[0]?.str || '', after: g[1]?.str || '' };
  });
  const textLines = lines.filter((l) => l.cells.length === 1 && l.text.length > 40);
  model.savings = {
    highlights,
    legend: legend.length >= 2 ? legend : ['Current costs', 'Costs after upgrades'],
    categories,
    text: paragraphs(textLines).join(' '),
  };
}

function parseEnvironment(page, model) {
  const lines = bodyLines(page);
  const cells = lines.flatMap((l) => l.cells);
  const big = cells.filter((c) => c.size >= 20 && /^[\d,.]+%?$/.test(c.str));
  const pct = big.find((c) => /%$/.test(c.str));
  const counts = big.filter((c) => c !== pct).sort((a, b) => b.y - a.y);
  const textLines = lines.filter((l) => l.cells.length === 1 && l.text.length > 30);
  model.environment = {
    carbon: pct?.str || '',
    trees: counts[0]?.str || '',
    cars: counts[1]?.str || '',
    text: paragraphs(textLines).join(' '),
  };
}

function parseFormulas(page, model) {
  const lines = bodyLines(page);
  const sections = model.formulas?.sections || [];
  let cur = sections[sections.length - 1] || null;
  for (const l of lines) {
    const eq = l.cells.findIndex((c) => c.str === '=');
    if (eq > 0) {
      if (!cur) { cur = { title: '', rows: [] }; sections.push(cur); }
      cur.rows.push({ label: l.cells.slice(0, eq).map((c) => c.str).join(' '), value: l.cells.slice(eq + 1).map((c) => c.str).join(' ') });
    } else if (/=/.test(l.text) && cur) {
      const [a, ...b] = l.text.split('=');
      cur.rows.push({ label: a.trim(), value: b.join('=').trim() });
    } else if (l.cells.length === 1) {
      if (cur && cur.rows.length && l.size < 12 && !cur.rows[cur.rows.length - 1].value.endsWith('.')) {
        // wrapped formula
        cur.rows[cur.rows.length - 1].value += ' ' + l.text;
      } else {
        cur = { title: l.text, rows: [] };
        sections.push(cur);
      }
    }
  }
  model.formulas = { sections };
}

// Split a text item that runs across a column edge, at the space nearest the edge.
// Character positions are estimated from the item's width. For number columns
// (Qty, Watts...) the split must leave a value that starts with a digit or "-".
function splitAcrossColumns(it, colX, columns) {
  const str = it.str.trim();
  const edge = colX.findIndex((x, i) => i > 0 && it.x < x - 3 && it.x + it.w > x + 2);
  if (edge === -1 || str.length < 2) return [it];
  const cw = it.w / str.length;
  const numeric = /^(qty|watts|each|total|labor)$/i.test(columns[edge] || '');
  let best = -1;
  for (let i = 0; i < str.length; i++) {
    if (str[i] !== ' ') continue;
    const tail = str.slice(i + 1).trim();
    if (!tail || (numeric && !/^[-\d$]/.test(tail))) continue;
    if (best === -1 || Math.abs(it.x + cw * (i + 1) - colX[edge]) < Math.abs(it.x + cw * (best + 1) - colX[edge])) best = i;
  }
  if (best === -1) return [it];
  const headW = cw * best;
  const head = { ...it, str: str.slice(0, best).trim(), w: headW };
  const tail = { ...it, str: str.slice(best + 1).trim(), x: Math.max(it.x + cw * (best + 1), colX[edge]), w: it.w - cw * (best + 1) };
  return [head, ...splitAcrossColumns(tail, colX, columns)];
}

function parseMaterials(page, model) {
  const lines = bodyLines(page);
  model.materials ||= { tables: [] };
  const tables = model.materials.tables;
  let cur = tables[tables.length - 1] || null;
  let lastRowY = null;
  for (const l of lines) {
    if (l.cells.length === 1 && /Fixtures/i.test(l.text) && l.size >= 12) {
      cur = { title: l.text, columns: [], colX: [], rows: [] };
      tables.push(cur);
      continue;
    }
    if (cur && /^Location$/i.test(l.cells[0]?.str) && l.cells.length >= 3) {
      if (!cur.columns.length) {
        cur.columns = l.cells.map((c) => c.str);
        cur.colX = l.cells.map((c) => c.x);
      }
      lastRowY = null;
      continue;
    }
    if (!cur || !cur.colX.length) continue;
    const row = cur.colX.map(() => '');
    // use raw text items here: a long fixture name can run right up to the Qty column,
    // and pdf.js may even join the two into one item ("Highbay ... F54T5/HO 180"), so split those
    for (const c of l.items.flatMap((it) => splitAcrossColumns(it, cur.colX, cur.columns))) {
      let idx = 0;
      cur.colX.forEach((x, i) => { if (c.x >= x - 3) idx = i; });
      const s = c.str.trim();
      row[idx] = row[idx] ? row[idx] + ' ' + s : s;
    }
    const continuation = !row[0] && lastRowY != null && lastRowY - l.y < l.size * 1.6 && cur.rows.length;
    if (continuation) {
      const prev = cur.rows[cur.rows.length - 1];
      row.forEach((v, i) => { if (v) prev[i] = (prev[i] ? prev[i] + ' ' : '') + v; });
    } else {
      cur.rows.push(row);
    }
    lastRowY = l.y;
  }
  for (const t of tables) delete t.colX;
}

function parseTerms(page, model) {
  const lines = bodyLines(page);
  model.terms ||= { blocks: [], signature: [] };
  const sigLines = lines.filter((l) => /_{4,}/.test(l.text));
  for (const l of sigLines) {
    for (const m of l.text.matchAll(/([A-Za-z][A-Za-z ]*?)\s*_{4,}/g)) model.terms.signature.push(m[1].trim());
  }
  const paras = paragraphs(lines.filter((l) => !sigLines.includes(l)));
  for (const p of paras) {
    const m = p.match(/^(\d+)\.\s*(.+)$/);
    if (m) {
      const colon = m[2].indexOf(':');
      if (colon > 0 && colon < 80) {
        model.terms.blocks.push({ type: 'item', num: m[1], title: m[2].slice(0, colon).trim(), body: m[2].slice(colon + 1).trim() });
      } else {
        model.terms.blocks.push({ type: 'item', num: m[1], title: '', body: m[2] });
      }
    } else {
      model.terms.blocks.push({ type: 'p', text: p });
    }
  }
}

// ---------- main ----------

export function parsePages(pages) {
  const model = {
    meta: { date: '', proposalNumber: '', customer: { contact: '', company: '', address: [] }, sender: { name: '', lines: [] }, companyHeader: [] },
    extra: [],
    warnings: [],
    pageTypes: [],
  };
  // company block repeated top-right on inner pages
  const withHeader = pages.find((p) => p.items.some((it) => it.y >= HEADER_MIN_Y && it.x > 300));
  if (withHeader) {
    model.meta.companyHeader = buildLines(withHeader.items.filter((it) => it.y >= HEADER_MIN_Y && it.x > 300)).map((l) => l.text);
  }
  let last = null;
  for (const page of pages) {
    let type = classify(page);
    // a page with no recognisable heading that follows materials/terms/formulas continues it
    if (type === 'unknown' && ['materials', 'terms', 'formulas'].includes(last)) type = last;
    model.pageTypes.push(type);
    try {
      switch (type) {
        case 'cover': break;
        case 'letter': parseLetter(page, model); break;
        case 'summary': parseSummary(page, model); break;
        case 'cashflow': parseCashFlow(page, model); break;
        case 'waiting': parseWaiting(page, model); break;
        case 'savings': parseSavings(page, model); break;
        case 'environment': parseEnvironment(page, model); break;
        case 'formulas': parseFormulas(page, model); break;
        case 'materials': parseMaterials(page, model); break;
        case 'terms': parseTerms(page, model); break;
        default: {
          const lines = bodyLines(page);
          if (lines.length) {
            model.extra.push({ page: page.n, paragraphs: paragraphs(lines) });
            model.warnings.push(`Page ${page.n} wasn't recognised; its text is kept under "Additional information". Check it.`);
          }
        }
      }
    } catch (err) {
      model.warnings.push(`Page ${page.n} (${type}) couldn't be read fully: ${err.message}`);
      model.extra.push({ page: page.n, paragraphs: paragraphs(bodyLines(page)) });
    }
    last = type;
  }
  if (!model.meta.proposalNumber) {
    const foot = pages.flatMap((p) => p.items).find((it) => /^Proposal:/.test(it.str));
    if (foot) model.meta.proposalNumber = foot.str.replace(/^Proposal:\s*/, '');
  }
  for (const t of model.materials?.tables || []) {
    const qi = t.columns.findIndex((c) => /^qty$/i.test(c));
    t.rows.forEach((r) => {
      if (qi >= 0 && r[1] && !/\d/.test(r[qi] || '')) model.warnings.push(`${t.title}: no quantity found for "${r[1]}". Check the fixture total.`);
    });
  }
  for (const key of ['letter', 'summary', 'materials', 'terms']) {
    if (!model[key]) model.warnings.push(`No ${key} page found in this PDF.`);
  }
  return model;
}

export async function parseProposal(pdfDoc) {
  return parsePages(await readPdfPages(pdfDoc));
}

// All text the parser saw (minus repeated header/footer). Used by the
// "nothing dropped" check.
export function sourceTokens(pages) {
  return pages.flatMap((p) => p.items.filter((it) => it.y < HEADER_MIN_Y && it.y > FOOTER_MAX_Y).map((it) => it.str));
}
