// Checks run after the new proposal is laid out. Shared by the web page and the CLI.

// Pages whose content runs into the footer. Self-contained so Playwright can run it in the page.
export function overflowPages() {
  return [...document.querySelectorAll('.page')]
    .map((p, i) => {
      const body = p.querySelector('.pg-body');
      const foot = p.querySelector('.pg-foot');
      if (!body || !foot) return null;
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
