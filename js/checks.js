// Checks run after the new proposal is laid out. Shared by the web page and the CLI.

// Pages whose content runs into the footer. Self-contained so Playwright can run it in the page.
export function overflowPages() {
  return [...document.querySelectorAll('.page')]
    .map((p, i) => {
      const title = p.querySelector('.cover-title');
      const meta = p.querySelector('.cover-meta');
      if (title && meta) return title.getBoundingClientRect().bottom > meta.getBoundingClientRect().top - 8 ? i + 1 : null;
      const body = p.querySelector('.pg-body');
      const foot = p.querySelector('.pg-foot');
      if (!body || !foot) return null;
      const pr = p.getBoundingClientRect();
      const wide = [...p.querySelectorAll('*')].some((el) => el.getBoundingClientRect().right > pr.right - 20 && !el.closest('.end-band, .cover-band, .tilegrid'));
      if (wide) return i + 1;
      const card = [...body.querySelectorAll('.card table')].some((t) => t.getBoundingClientRect().right > t.closest('.card').getBoundingClientRect().right + 1);
      if (card) return i + 1;
      const last = [...body.querySelectorAll('*')]
        .filter((el) => !el.closest('.end-band'))
        .reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
      return last > foot.getBoundingClientRect().top - 4 ? i + 1 : null;
    })
    .filter(Boolean);
}

// Figures in the original that don't appear anywhere in the new version.
export function missingFigures(sourceStrings, outText) {
  const text = outText.replace(/\s+/g, ' ');
  const tokens = [...new Set(sourceStrings
    .filter((s) => !/^\$[\d.]+[KM]$/.test(s.trim())) // rounded chart labels like $7.8K repeat table values
    .flatMap((s) => s.match(/\$?\d[\d,]*(\.\d+)?%?/g) || []))];
  return tokens
    .filter((t) => !/^(\d|\d\d|20\d\d)$/.test(t)) // years and small counters (chart axes, list numbers)
    .filter((t) => !text.includes(t));
}

// Render into `container`, then measure. If the terms page is too full, move
// more of the terms onto a next page and try again. Runs in the browser.
export async function fitProposal(container, model, renderProposal) {
  let termsLimit = 4600;
  for (let tries = 0; tries < 6; tries++) {
    container.innerHTML = renderProposal(model, { termsLimit });
    await document.fonts.ready;
    await Promise.all([...container.querySelectorAll('img')].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))));
    const pages = [...container.querySelectorAll('.page')];
    const bad = overflowPages();
    if (!bad.some((n) => pages[n - 1]?.classList.contains('p-terms'))) return bad;
    termsLimit -= 500;
  }
  return overflowPages();
}
