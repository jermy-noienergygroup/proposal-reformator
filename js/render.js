// Builds the NOI-branded proposal (HTML pages, US Letter) from parsed data.
// Pure function: renderProposal(model, options) -> HTML string of .page elements.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const num = (s) => {
  const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
};

const KEEP = { ROI: 'ROI', HVAC: 'HVAC', LED: 'LED', LEDS: 'LEDs', KWH: 'kWh', KW: 'kW', CO2: 'CO2', NOI: 'NOI', NJ: 'NJ' };
// "RETURN ON INVESTMENT (ROI)" -> "Return on investment (ROI)"
export function sentenceCase(s) {
  const words = String(s).trim().split(/\s+/);
  return words
    .map((w, i) => {
      const bare = w.replace(/[^A-Za-z0-9]/g, '');
      if (KEEP[bare.toUpperCase()] && (bare === bare.toUpperCase() || KEEP[bare.toUpperCase()] === bare)) return w.replace(bare, KEEP[bare.toUpperCase()]);
      const lw = w.toLowerCase();
      return i === 0 ? lw.charAt(0).toUpperCase() + lw.slice(1) : lw;
    })
    .join(' ');
}

// ---------- brand pieces ----------

// ---------- light bars: one row per page, varied ----------
// Same height and total width every time (6 pills, 116px + gaps). Widths,
// order and colours change. Green is the majority most of the time; now and
// then blue leads. Seeded from the proposal and page, so a proposal always
// comes out the same but its pages don't repeat each other.
function seeded(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function barPattern(seed, { greenLed = false } = {}) {
  // 6 or 7 pills. The whole row is always 136px wide (pills + 4px gaps).
  const rnd = seeded(seed);
  const n = rnd() < 0.5 ? 6 : 7;
  const TOTAL = 136 - 4 * (n - 1), MIN = 6, MAX = 38;
  let w;
  for (let tries = 0; tries < 50; tries++) {
    const raw = Array.from({ length: n }, () => 0.25 + rnd());
    const sum = raw.reduce((a, b) => a + b, 0);
    w = raw.map((r) => Math.round((r / sum) * TOTAL));
    w[w.length - 1] += TOTAL - w.reduce((a, b) => a + b, 0);
    if (w.every((x) => x >= MIN && x <= MAX)) break;
  }
  // blue is usually a minority; about 1 row in 5 is half blue or more
  const r = rnd();
  const half = Math.ceil(n / 2);
  let blue = r < 0.12 ? 1 : r < 0.78 ? 2 : r < 0.92 ? half : half + 1;
  if (greenLed) blue = Math.min(blue, 2);
  const idx = Array.from({ length: n }, (_, i) => i).sort(() => rnd() - 0.5).slice(0, blue);
  return w.map((width, i) => ({ width, color: idx.includes(i) ? 'blue' : 'green' }));
}
const bars = (seed, lg = false, opts) => `<div class="noi-bars${lg ? ' noi-bars--lg' : ''}" aria-hidden="true">${barPattern(seed, opts)
  .map((p) => `<i style="width:${p.width}px" class="${p.color === 'blue' ? 'is-blue' : ''}"></i>`).join('')}</div>`;

const ICONS = {
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  tree: '<path d="M12 2 6 10h3l-4 6h4l-3 5h12l-3-5h4l-4-6h3z"/><path d="M12 21v2"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
};
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// Ceiling-tile pattern: 8 x 10 units, 2:1 panels and squares, ~40% switched on, one glow.
const COVER_TILES = [
  [0, 0, 4, 2, 'blue'], [4, 0, 2, 1], [6, 0, 2, 1], [4, 1, 2, 1], [6, 1, 2, 2, 'green'],
  [0, 2, 2, 1], [2, 2, 2, 1], [4, 2, 2, 1],
  [0, 3, 2, 1], [2, 3, 4, 2, 'deep'], [6, 3, 2, 1],
  [0, 4, 2, 2, 'green'], [6, 4, 2, 1, 'glow'],
  [2, 5, 2, 2], [4, 5, 2, 1], [6, 5, 2, 2],
  [0, 6, 2, 1], [4, 6, 2, 1, 'blue'],
  [0, 7, 2, 1], [2, 7, 2, 1], [4, 7, 2, 2, 'green'], [6, 7, 2, 1],
  [0, 8, 2, 1], [2, 8, 2, 2], [6, 8, 2, 1],
  [0, 9, 2, 1], [4, 9, 2, 1], [6, 9, 2, 1],
];
function tileGrid(tiles, cols, rows) {
  const U = 48, G = 8;
  const w = cols * U + (cols - 1) * G, h = rows * U + (rows - 1) * G;
  const rects = tiles.map(([c, r, cw, rh, cls = 'tile']) =>
    `<rect class="t-${cls}" x="${c * (U + G)}" y="${r * (U + G)}" width="${cw * U + (cw - 1) * G}" height="${rh * U + (rh - 1) * G}" rx="8"/>`).join('');
  return `<svg class="tilegrid" viewBox="0 0 ${w} ${h}" aria-hidden="true">${rects}</svg>`;
}
// one row of small square tiles for page footers
const tileStrip = (n = 12, on = { 2: 'green', 5: 'blue', 6: 'green', 9: 'green' }) =>
  tileGrid(Array.from({ length: n }, (_, i) => [i, 0, 1, 1, on[i] || 'tile']), n, 1);

// ---------- charts (plain SVG, values printed on the bars) ----------

function barChart(points, { height = 300, color = 'green', valueKey = 'display' } = {}) {
  const W = 680, H = height, top = 28, bottom = 34, left = 8, right = 8;
  const max = Math.max(...points.map((p) => p.value || 0), 1);
  const slot = (W - left - right) / points.length;
  const bw = Math.min(56, slot * 0.62);
  const ch = H - top - bottom;
  const bars = points.map((p, i) => {
    const h = Math.max(2, ((p.value || 0) / max) * ch);
    const x = left + i * slot + (slot - bw) / 2;
    const y = top + ch - h;
    return `<rect class="b-${color}" x="${x}" y="${y}" width="${bw}" height="${h}" rx="6"/>
      <text class="bar-val" x="${x + bw / 2}" y="${y - 8}" text-anchor="middle">${esc(p[valueKey])}</text>
      <text class="bar-lab" x="${x + bw / 2}" y="${H - 12}" text-anchor="middle">${esc(p.label)}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><line class="axis" x1="${left}" x2="${W - right}" y1="${top + ch}" y2="${top + ch}"/>${bars}</svg>`;
}

function groupedChart(categories, legend) {
  const W = 680, H = 250, top = 28, bottom = 34, left = 8, right = 8;
  const vals = categories.flatMap((c) => [num(c.current), num(c.after)]).filter((v) => !isNaN(v));
  const max = Math.max(...vals, 1);
  const slot = (W - left - right) / categories.length;
  const bw = Math.min(54, slot * 0.3);
  const ch = H - top - bottom;
  const g = categories.map((c, i) => {
    const cx = left + i * slot + slot / 2;
    const one = (v, x, cls) => {
      const h = Math.max(2, (num(v) / max) * ch || 2);
      const y = top + ch - h;
      return `<rect class="${cls}" x="${x}" y="${y}" width="${bw}" height="${h}" rx="6"/><text class="bar-val" x="${x + bw / 2}" y="${y - 8}" text-anchor="middle">${esc(v)}</text>`;
    };
    return one(c.current, cx - bw - 3, 'b-before') + one(c.after, cx + 3, 'b-green') +
      `<text class="bar-lab" x="${cx}" y="${H - 12}" text-anchor="middle">${esc(c.label)}</text>`;
  }).join('');
  return `<div class="legend"><span><i class="sw sw-before"></i>${esc(sentenceCase(legend[0]))}</span><span><i class="sw sw-green"></i>${esc(sentenceCase(legend[1]))}</span></div>
  <svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><line class="axis" x1="${left}" x2="${W - right}" y1="${top + ch}" y2="${top + ch}"/>${g}</svg>`;
}

// ---------- page shell ----------

function shell(ctx, { eyebrow, title, body, cls = '' }) {
  return `<section class="page ${cls}">
  <header class="pg-head">
    <img class="pg-logo" src="${ctx.logo}" alt="NOI Energy Group">
    <div class="pg-co">${ctx.model.meta.companyHeader.map(esc).join('<br>')}</div>
  </header>
  <div class="pg-title">
    <div class="eyebrow">${esc(eyebrow ?? ctx.projectLine)}</div>
    <h1>${esc(title)}</h1>
    ${bars(ctx.model.meta.proposalNumber + '|' + title, true)}
  </div>
  <div class="pg-body">${body}</div>
  <footer class="pg-foot">
    <span>Proposal ${esc(ctx.model.meta.proposalNumber)}</span>
    <span class="pg-num"></span>
  </footer>
</section>`;
}

const stat = (label, value, { note = '', tone = '' } = {}) =>
  `<div class="stat ${tone}"><div class="stat-eyebrow">${esc(label)}</div><div class="stat-value">${esc(value)}</div>${note ? `<div class="stat-note">${esc(note)}</div>` : ''}</div>`;

function kvTable(rows, { totals = /^total (annual|savings|cost)/i } = {}) {
  return `<table class="kv">${rows.map((r) => `<tr class="${totals.test(r.label) ? 'is-total' : ''}"><th>${esc(r.label)}</th><td>${esc(r.value)}</td></tr>`).join('')}</table>`;
}

// ---------- pages ----------

// The cover ceiling carries the project: the share of tiles switched on (green)
// matches the energy reduction, plus one glow tile, the "switched on" moment.
function dataTiles(reductionPct, seed) {
  // Green tiles = the energy reduction (their area matches the percentage).
  // Of the rest: one glow tile, about a quarter blue/navy for the brand mix,
  // and the remainder pale, so "unlit" still reads as most of what's left.
  const rnd = seeded(seed);
  const tiles = COVER_TILES.map(([c, r, w, h]) => [c, r, w, h, 'tile']);
  const area = (t) => t[2] * t[3];
  const total = tiles.reduce((a, t) => a + area(t), 0);
  const target = Math.round((reductionPct / 100) * total);
  const order = tiles.map((_, i) => i).sort(() => rnd() - 0.5);
  let lit = 0;
  for (const i of order) {
    if (Math.abs(lit + area(tiles[i]) - target) <= Math.abs(lit - target)) { tiles[i][4] = 'green'; lit += area(tiles[i]); }
  }
  const rest = order.filter((i) => tiles[i][4] === 'tile');
  const glow = rest.find((i) => area(tiles[i]) === 2);
  if (glow != null) tiles[glow][4] = 'glow';
  const restArea = rest.reduce((a, i) => a + area(tiles[i]), 0);
  let accent = 0;
  const accentTarget = Math.max(2, Math.round(restArea * 0.25));
  let k = 0;
  for (const i of rest) {
    if (i === glow || accent >= accentTarget) continue;
    if (accent + area(tiles[i]) > accentTarget + 1) continue;
    tiles[i][4] = k++ % 3 === 2 ? 'deep' : 'blue';
    accent += area(tiles[i]);
  }
  return tiles;
}

const wholeDollars = (v) => {
  const n = num(v);
  return isNaN(n) ? '' : '$' + Math.round(n).toLocaleString('en-US');
};

function cover(ctx) {
  const m = ctx.model.meta;
  const c = m.customer;
  const rows = ctx.model.summary?.sections.flatMap((s) => s.rows) || [];
  const hi = ctx.model.summary?.highlights || [];
  const annual = (hi.find((h) => /annual savings/i.test(h.label)) || rows.find((r) => /total annual savings/i.test(r.label)))?.value;
  const reduction = rows.find((r) => /energy reduction/i.test(r.label))?.value || ctx.model.environment?.carbon;
  const pct = num(reduction);
  const tiles = isNaN(pct) ? COVER_TILES : dataTiles(pct, m.proposalNumber);
  const headline = annual && num(annual) > 0 ? `Save ${wholeDollars(annual)} a year` : `LED lighting upgrade for ${c.company || 'your building'}`;
  const sub = annual && num(annual) > 0 ? `LED lighting upgrade for ${c.company || 'your building'}` : '';
  return `<section class="page cover">
  <img class="cover-logo" src="${ctx.logo}" alt="NOI Energy Group">
  <div class="cover-art">
    ${tileGrid(tiles, 8, 10)}
    ${isNaN(pct) ? '' : `<div class="cover-caption"><span class="cover-pct">${esc(reduction)}</span><span>less energy. The green tiles show the share of lighting energy this upgrade saves.</span></div>`}
  </div>
  <div class="cover-title">
    <div class="eyebrow">Lighting proposal</div>
    <h1>${annual && num(annual) > 0 ? `Save ${esc(wholeDollars(annual))}<br>a year` : esc(headline)}</h1>
    ${sub ? `<p class="cover-sub">${esc(sub)}</p>` : ''}
    ${bars(m.proposalNumber + '|cover', true, { greenLed: true })}
  </div>
  <div class="cover-meta">
    <div>
      <div class="eyebrow">Prepared for</div>
      <p><strong>${esc(c.company)}</strong>${c.contact ? `<br>${esc(c.contact)}` : ''}${c.address.map((a) => `<br>${esc(a)}`).join('')}</p>
    </div>
    <div>
      <div class="eyebrow">Prepared by</div>
      <p><strong>${esc(m.sender.name)}</strong><br>NOI Energy Group${m.sender.phone ? `<br>${esc(m.sender.phone)}` : ''}${m.sender.email ? `<br>${esc(m.sender.email)}` : ''}</p>
    </div>
    <div>
      <div class="eyebrow">Date</div>
      <p>${esc(m.date)}</p>
      <div class="eyebrow">Proposal number</div>
      <p class="mono">${esc(m.proposalNumber)}</p>
    </div>
  </div>
  <div class="cover-band">
    <img src="${ctx.logoDark}" alt="">
    <span>${m.companyHeader.map(esc).join(' &middot; ')}</span>
  </div>
</section>`;
}

function letter(ctx) {
  const { meta, letter: L } = ctx.model;
  const c = meta.customer;
  const body = `
  <div class="letter">
    <p class="muted">${esc(meta.date)}</p>
    <p>${[c.contact, c.company, ...c.address].filter(Boolean).map(esc).join('<br>')}</p>
    <p class="re"><span class="eyebrow">Proposal number</span><br>${esc(meta.proposalNumber)}</p>
    ${L.greeting ? `<p>${esc(L.greeting)}</p>` : ''}
    ${L.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
    ${L.closing ? `<p>${esc(L.closing)}</p>` : ''}
    <div class="sig">
      <div class="sig-name">${esc(meta.sender.name)}</div>
      <p>${meta.sender.lines.map(esc).join('<br>')}</p>
    </div>
  </div>`;
  return shell(ctx, { title: 'Thank you for the opportunity', body, cls: 'p-letter' });
}

function summary(ctx) {
  const S = ctx.model.summary;
  const find = (re) => S.highlights.find((h) => re.test(h.label)) || S.sections.flatMap((s) => s.rows).find((r) => re.test(r.label));
  const cost = find(/project cost/i);
  const noCost = cost && num(cost.value) === 0;
  const picks = noCost
    ? [[cost, 'cost'], [find(/annual savings/i), 'green'], [find(/total savings over/i), ''], [find(/energy reduction/i), 'green']]
    : [[cost, 'cost'], [find(/annual savings/i), 'green'], [find(/payback/i), ''], [find(/annualized roi/i), '']];
  const used = new Set(picks.map(([p]) => p?.label));
  // highlights already covered by a table row (same or longer label) aren't repeated
  const extraHi = S.highlights.filter((h) => !used.has(h.label) && !S.sections.some((s) => s.rows.some((r) => r.label.toLowerCase().startsWith(h.label.toLowerCase()))));
  const stats = picks.filter(([p]) => p).map(([p, tone]) => stat(p.label, p.value, { tone: tone === 'green' ? 'is-green' : '' })).join('');
  const cards = S.sections.map((s) => `<div class="plain"><h3>${esc(sentenceCase(s.title))}</h3>${kvTable(s.rows)}</div>`).join('');
  const body = `<div class="stats stats-4">${stats}</div>
    ${extraHi.length ? `<div class="card">${kvTable(extraHi)}</div>` : ''}
    <div class="grid-2">${cards}</div>`;
  return shell(ctx, { title: 'Summary', body, cls: 'p-summary' });
}

function cashFlow(ctx) {
  const C = ctx.model.cashFlow;
  const table = `<table class="grid-table">
    <thead><tr><th>Year</th>${C.header.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${C.rows.map((r) => `<tr class="${/net|cum/i.test(r.label) ? 'is-total' : ''}"><th>${esc(r.label)}</th>${r.values.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
  const body = `<div class="plain"><h3>${esc(sentenceCase(C.title))}</h3>${table}</div>
    ${C.chart.length ? `<div class="card"><h3>${esc(sentenceCase(C.chartTitle.replace(/\s*chart$/i, '')))}</h3>${barChart(C.chart, { height: 380 })}</div>` : ''}`;
  return shell(ctx, { title: 'Cash flow analysis', body, cls: 'p-cash' });
}

function waiting(ctx) {
  const W = ctx.model.costOfWaiting;
  const body = `<div class="card"><h3>Savings missed by waiting</h3>${barChart(W.points, { height: 440, color: 'blue' })}</div>
    <div class="band-deep"><p>${esc(W.text)}</p></div>`;
  return shell(ctx, { title: 'The cost of waiting', body, cls: 'p-wait' });
}

function savings(ctx) {
  const S = ctx.model.savings;
  const stats = S.highlights.map((h) => stat(h.label, h.value, { tone: 'is-green' })).join('');
  const table = `<table class="grid-table compact"><thead><tr><th></th><th>${esc(sentenceCase(S.legend[0]))}</th><th>${esc(sentenceCase(S.legend[1]))}</th></tr></thead>
    <tbody>${S.categories.map((c) => `<tr class="${/total/i.test(c.label) ? 'is-total' : ''}"><th>${esc(c.label)}</th><td>${esc(c.current)}</td><td>${esc(c.after)}</td></tr>`).join('')}</tbody></table>`;
  const body = `<div class="stats stats-2">${stats}</div>
    <div class="card"><h3>Annual costs, before and after</h3>${groupedChart(S.categories, S.legend)}${table}</div>
    <div class="callout"><p>${esc(S.text)}</p></div>`;
  return shell(ctx, { title: 'Savings analysis', body, cls: 'p-savings' });
}

function environment(ctx) {
  const E = ctx.model.environment;
  const card = (ic, value, label, tone) => `<div class="env ${tone}">${icon(ic)}<div class="stat-value">${esc(value)}</div><div class="stat-eyebrow">${label}</div></div>`;
  const body = `<div class="env-row">
      ${E.carbon ? card('leaf', E.carbon, 'Carbon reduction', 'is-green') : ''}
      ${E.trees ? card('tree', E.trees, 'Trees planted', '') : ''}
      ${E.cars ? card('car', E.cars, 'Cars removed', '') : ''}
    </div>
    <div class="callout"><div class="eyebrow">Doing your part</div><p>${esc(E.text)}</p></div>`;
  return shell(ctx, { title: 'Environmental impact', body, cls: 'p-env' });
}

function formulas(ctx) {
  const F = ctx.model.formulas;
  const body = `<div class="formulas">${F.sections.map((s) => `<div class="plain f-card"><h3>${esc(s.title)}</h3>
    <dl>${s.rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join('')}</dl></div>`).join('')}</div>`;
  return shell(ctx, { title: 'Formulas and assumptions', body, cls: 'p-formulas' });
}

function materialsPages(ctx) {
  const tables = ctx.model.materials.tables;
  // hide price columns that are blank ("-") on every row; nothing is lost
  const prepared = tables.map((t) => {
    const keep = t.columns.map((_, i) => i === 0 || t.rows.some((r) => r[i] && r[i] !== '-'));
    const qi = t.columns.findIndex((c) => /^qty$/i.test(c));
    const total = qi >= 0 ? t.rows.reduce((s, r) => s + (num(r[qi]) || 0), 0) : null;
    return { ...t, keep, qi, total };
  });
  // paginate: ~24 rows per page across tables
  const pages = [[]];
  let budget = 24;
  for (const t of prepared) {
    let rows = t.rows;
    let first = true;
    while (rows.length) {
      if (budget < 4) { pages.push([]); budget = 24; }
      const take = rows.slice(0, budget - 2);
      pages[pages.length - 1].push({ ...t, rows: take, cont: !first, last: rows.length === take.length });
      budget -= take.length + 3;
      rows = rows.slice(take.length);
      first = false;
    }
  }
  return pages.map((group) => {
    const body = group.map((t) => {
      const cols = t.columns.map((c, i) => (t.keep[i] ? i : -1)).filter((i) => i >= 0);
      const numeric = (i) => /^(qty|watts|each|total|labor)$/i.test(t.columns[i]);
      return `<div class="plain"><h3>${esc(t.title)}${t.cont ? ' (continued)' : ''}</h3>
      <table class="grid-table mat">
        <thead><tr>${cols.map((i) => `<th class="${numeric(i) ? 'num' : ''}">${esc(t.columns[i])}</th>`).join('')}</tr></thead>
        <tbody>${t.rows.map((r) => `<tr>${cols.map((i) => `<td class="${numeric(i) ? 'num' : ''}">${esc(r[i])}</td>`).join('')}</tr>`).join('')}
        ${t.last && t.total != null ? `<tr class="is-total">${cols.map((i, k) => (i === t.qi ? `<td class="num">${t.total.toLocaleString('en-US')}</td>` : k === 0 ? '<td>Total fixtures</td>' : '<td></td>')).join('')}</tr>` : ''}
        </tbody>
      </table></div>`;
    }).join('');
    return shell(ctx, { title: 'Materials summary', body, cls: 'p-materials' });
  });
}

function termsPages(ctx) {
  const LIMIT = ctx.termsLimit;
  const T = ctx.model.terms;
  const company = ctx.model.meta.customer.company;
  const blockHtml = (b) => (b.type === 'item'
    ? `<li><span class="t-num">${esc(b.num)}</span><div>${b.title ? `<strong>${esc(b.title)}.</strong> ` : ''}${esc(b.body)}</div></li>`
    : `<p>${esc(b.text)}</p>`);
  // split long terms over several pages (rough character budget)
  const pages = [[]];
  let used = 0;
  for (const b of T.blocks) {
    const len = (b.text || b.body || '').length + 120;
    if (used + len > LIMIT && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(b);
    used += len;
  }
  return pages.map((blocks, pi) => {
    let html = '';
    let inList = false;
    for (const b of blocks) {
      if (b.type === 'item' && !inList) { html += '<ol class="terms-list">'; inList = true; }
      if (b.type !== 'item' && inList) { html += '</ol>'; inList = false; }
      html += blockHtml(b);
    }
    if (inList) html += '</ol>';
    const last = pi === pages.length - 1;
    const sign = last && T.signature.length
      ? `<div class="sign"><div class="eyebrow">Accepted${company ? ` for ${esc(company)}` : ''}</div>
        <div class="sign-row">${T.signature.map((f) => `<div class="sign-field"><div class="sign-line"></div><span>${esc(f)}</span></div>`).join('')}</div></div>`
      : '';
    const end = last ? `<div class="end-band"><img src="${ctx.logoDark}" alt="NOI Energy Group"><div>${[ctx.model.meta.sender.phone && icon('phone') + esc(ctx.model.meta.sender.phone), ctx.model.meta.sender.email && icon('mail') + esc(ctx.model.meta.sender.email), ctx.model.meta.companyHeader.slice(1).length && icon('pin') + ctx.model.meta.companyHeader.slice(1).map(esc).join(', ')].filter(Boolean).map((s) => `<span>${s}</span>`).join('')}</div></div>` : '';
    return shell(ctx, { title: pi ? 'Terms and conditions (continued)' : 'Terms and conditions', body: `<div class="terms">${html}</div>${sign}${end}`, cls: 'p-terms' + (last ? ' has-end' : '') });
  });
}

function extraPages(ctx) {
  return ctx.model.extra.map((e) => shell(ctx, { title: 'Additional information', body: `<div class="letter">${e.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>` }));
}

// termsLimit: rough characters per terms page. The page lowers it and re-renders
// when the measured terms page is too full (see fitProposal).
export function renderProposal(model, { logo = 'assets/noi-logo.svg', logoDark = 'assets/noi-logo-on-dark.svg', termsLimit = 4600 } = {}) {
  const c = model.meta.customer;
  const ctx = {
    model, logo, logoDark, termsLimit,
    projectLine: [c.company, c.address[0]].filter(Boolean).join(' · ') || 'Lighting proposal',
  };
  const pages = [cover(ctx)];
  if (model.letter) pages.push(letter(ctx));
  if (model.summary) pages.push(summary(ctx));
  if (model.cashFlow) pages.push(cashFlow(ctx));
  if (model.costOfWaiting) pages.push(waiting(ctx));
  if (model.savings) pages.push(savings(ctx));
  if (model.environment) pages.push(environment(ctx));
  if (model.formulas) pages.push(formulas(ctx));
  if (model.materials) pages.push(...materialsPages(ctx));
  pages.push(...extraPages(ctx));
  if (model.terms) pages.push(...termsPages(ctx));
  const total = pages.length;
  return pages.map((p, i) => p.replace('<span class="pg-num"></span>', `<span class="pg-num">Page ${i + 1} of ${total}</span>`)).join('\n');
}
