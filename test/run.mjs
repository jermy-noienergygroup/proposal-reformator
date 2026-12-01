// Plain Node tests, no installs needed:  node test/run.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { parsePages, sourceTokens } from '../js/parse.js';
import { renderProposal, sentenceCase } from '../js/render.js';
import { missingFigures } from '../js/checks.js';

const { pages } = JSON.parse(fs.readFileSync(new URL('./sample-pages.json', import.meta.url)));
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

const model = parsePages(pages);
const html = renderProposal(model);
const text = html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&middot;/g, '·');

test('every page recognised', () => {
  assert.deepEqual(model.pageTypes, ['cover', 'letter', 'summary', 'cashflow', 'waiting', 'savings', 'environment', 'formulas', 'materials', 'terms']);
  assert.equal(model.extra.length, 0);
  assert.deepEqual(model.warnings, []);
});

test('customer and proposal details', () => {
  assert.equal(model.meta.customer.company, 'Sample Co');
  assert.equal(model.meta.customer.contact, 'Jane Sample');
  assert.deepEqual(model.meta.customer.address, ['100 Example Ave', 'Lakewood, NJ 08701']);
  assert.equal(model.meta.date, 'October 13, 2026');
  assert.equal(model.meta.sender.name, 'Moshe Tress');
  assert.equal(model.letter.paragraphs.length, 2);
});

test('summary figures', () => {
  const rows = Object.fromEntries(model.summary.sections.flatMap((s) => s.rows.map((r) => [r.label, r.value])));
  assert.equal(rows['Total Annual Savings'], '$7,767.06');
  assert.equal(rows['Energy Reduction'], '78%');
  assert.equal(model.summary.sections.length, 4);
});

test('cash flow table and chart', () => {
  assert.equal(model.cashFlow.rows.length, 6);
  assert.equal(model.cashFlow.chart.at(-1).value, 77671);
  assert.equal(model.costOfWaiting.points.length, 6);
  assert.equal(model.costOfWaiting.points.at(-1).display, '$233,012');
});

test('savings categories pair current and after', () => {
  assert.deepEqual(model.savings.categories.map((c) => [c.label, c.current, c.after]), [
    ['Energy Costs', '$8,598', '$1,890'], ['Maintenance Costs', '$132', '$51'], ['HVAC Costs', '$1,253', '$276'], ['Total Costs', '$9,984', '$2,216'],
  ]);
});

test('fixture rows keep wrapped names and quantities', () => {
  const proposed = model.materials.tables.find((t) => /Proposed/.test(t.title));
  assert.deepEqual(proposed.rows[1].slice(0, 4), ['Warehouses', '4ft LED Strip Light w/ Motion Sensors', '18', '30 W']);
});

test('fixture name and quantity joined in one text piece are split (Burlington case)', () => {
  const copy = JSON.parse(JSON.stringify(pages));
  const mat = copy.find((p) => p.items.some((it) => it.str === 'Existing Fixtures'));
  // join "8FT Strip F96T12 75W 2L" and its Qty "18" into one item, like pdf.js does when they nearly touch
  const name = mat.items.find((it) => it.str === '8FT Strip F96T12 75W 2L');
  const qtyIdx = mat.items.findIndex((it) => it.str === '18' && Math.abs(it.y - name.y) < 1);
  const qty = mat.items[qtyIdx];
  name.str = '8FT Strip F96T12 75W 2L 18';
  name.w = qty.x + qty.w - name.x;
  mat.items.splice(qtyIdx, 1);
  const m = parsePages(copy);
  const existing = m.materials.tables.find((t) => /Existing/.test(t.title));
  assert.deepEqual(existing.rows[1], ['Warehouses', '8FT Strip F96T12 75W 2L', '18', '173 W']);
  assert.deepEqual(m.warnings, []);
});

test('a blank quantity is flagged', () => {
  const copy = JSON.parse(JSON.stringify(pages));
  const mat = copy.find((p) => p.items.some((it) => it.str === 'Existing Fixtures'));
  mat.items = mat.items.filter((it) => it.str !== '68' || it.y < 500);
  const m = parsePages(copy);
  assert.ok(m.warnings.some((w) => /no quantity found for "2x4 Troffer F40T12 4L"/.test(w)));
});

test('terms are kept word for word', () => {
  const items = model.terms.blocks.filter((b) => b.type === 'item');
  assert.equal(items.length, 7);
  assert.equal(items[1].title, 'No Charges to Sample Co');
  assert.deepEqual(model.terms.signature, ['Date', 'Name']);
});

test('no figure from the original is missing in the new version', () => {
  assert.deepEqual(missingFigures(sourceTokens(pages), text), []);
});

test('missing-figure check does catch a dropped value', () => {
  assert.deepEqual(missingFigures(['$9,999.99'], text), ['$9,999.99']);
});

test('ten pages, numbered', () => {
  assert.equal((html.match(/class="page /g) || []).length, 10);
  assert.ok(text.includes('Page 10 of 10'));
});

test('sentence case keeps acronyms', () => {
  assert.equal(sentenceCase('RETURN ON INVESTMENT (ROI)'), 'Return on investment (ROI)');
  assert.equal(sentenceCase('COST SAVINGS'), 'Cost savings');
});

console.log(`\n${passed} passed`);
