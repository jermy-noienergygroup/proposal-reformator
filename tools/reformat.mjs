#!/usr/bin/env node
// Command-line reformatter: old proposal PDF in, NOI-branded PDF out.
//
//   node tools/reformat.mjs <input.pdf> [output.pdf] [--html out.html] [--json out.json]
//
// Needs Node 18+, `npm install`, and a Chrome/Chromium (set CHROME_PATH if
// Playwright's own browser isn't installed).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { chromium } from 'playwright';
import { readPdfPages, parsePages, sourceTokens } from '../js/parse.js';
import { renderProposal } from '../js/render.js';
import { overflowPages, missingFigures } from '../js/checks.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const htmlOut = flag('--html');
const jsonOut = flag('--json');
const [input, outArg] = args;
if (!input) {
  console.error('Usage: node tools/reformat.mjs <input.pdf> [output.pdf] [--html out.html] [--json out.json]');
  process.exit(1);
}
const output = outArg || input.replace(/\.pdf$/i, '') + ' - NOI.pdf';

const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(input)), verbosity: 0 }).promise;
const pages = await readPdfPages(doc);
const model = parsePages(pages);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(model, null, 2));

const html = `<!doctype html><html><head><meta charset="utf-8">
<title>${model.meta.proposalNumber}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Sora:wght@600;700&display=swap">
<link rel="stylesheet" href="css/proposal.css">
</head><body><div class="pages">${renderProposal(model)}</div></body></html>`;
if (htmlOut) fs.writeFileSync(htmlOut, html);

// open from a real file so the stylesheet and logos (local files) load
const tmp = path.join(root, `.render-${process.pid}.html`);
fs.writeFileSync(tmp, html);
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
try {
  await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load', timeout: 20000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
} finally {
  fs.rmSync(tmp, { force: true });
}
const hasBrandFonts = await page.evaluate(() => {
  const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
  return loaded.includes('Sora') && loaded.includes('Figtree');
});
if (!hasBrandFonts) {
  model.warnings.push('Sora/Figtree could not be loaded (offline?). A fallback font was used; run online for the real brand fonts.');
  await page.addStyleTag({ content: ':root{--font-display:"Inter Display","Inter","Helvetica Neue",Arial,sans-serif;--font-sans:"Inter","Helvetica Neue",Arial,sans-serif}' });
  await page.evaluate(() => document.fonts.ready);
}

// Layout: re-render with the terms split over more pages until nothing is too full
let tooFull = await page.evaluate(overflowPages);
for (let limit = 4100; limit >= 2100 && tooFull.length; limit -= 500) {
  const termsPages = await page.evaluate(() => [...document.querySelectorAll('.page')].map((p) => p.classList.contains('p-terms')));
  if (!tooFull.some((n) => termsPages[n - 1])) break;
  const again = renderProposal(model, { termsLimit: limit });
  await page.evaluate((h) => { document.querySelector('.pages').innerHTML = h; }, again);
  await page.evaluate(() => Promise.all([...document.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })))));
  tooFull = await page.evaluate(overflowPages);
}
for (const n of tooFull) model.warnings.push(`Page ${n} of the new proposal is too full; check it.`);

// Content check: every figure in the original appears in the new version
const missing = missingFigures(sourceTokens(pages), await page.evaluate(() => document.body.innerText));
if (missing.length) model.warnings.push(`Figures from the original not found in the new version: ${missing.join(', ')}`);

await page.pdf({ path: output, format: 'Letter', printBackground: true, preferCSSPageSize: true });
await browser.close();

console.log(`Saved ${output}`);
console.log(`Pages read: ${model.pageTypes.join(', ')}`);
if (model.warnings.length) {
  console.log('\nCheck before sending:');
  for (const w of model.warnings) console.log(' - ' + w);
} else console.log('No problems found.');
