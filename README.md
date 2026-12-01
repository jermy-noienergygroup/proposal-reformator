# Proposal reformator

Turns a proposal PDF from the current proposal tool into a NOI Energy Group branded PDF (NOI brand system: logo, Sora/Figtree, green and blue, ceiling-tile pattern, light bars).

## Use it (no install)

1. Open the web page (GitHub Pages, see setup below).
2. Choose the proposal PDF, or drop it on the page.
3. Read the box that appears:
   - **Ready**: every page was read and every figure from the original is in the new version.
   - **Check before sending**: something needs a look (a page it didn't recognize, a page that's too full, a fixture row with no quantity, or a figure it couldn't find).
4. Click **Save as PDF**. In the print window choose *Save as PDF*; turn on *Background graphics* if it's off. The file name defaults to the original name plus " - NOI".

The PDF is read and rebuilt **in the browser on your device**. Nothing is uploaded, so customer proposals never end up in this repo or on a server. Works best in Chrome or Edge on a computer; phones work too.

## What it changes and what it doesn't

- Same 10 sections, same order: cover, letter, summary, cash flow, cost of waiting, savings analysis, environmental impact, formulas, materials, terms.
- **All figures and the terms are copied word for word** from the original. The only text added: page titles in sentence case, small labels ("Prepared for", "Savings missed by waiting", "Accepted for …"), and a computed **Total fixtures** count on the materials page.
- Price columns (Each / Total / Labor) are hidden when every row is "-". If any row has a price, the column shows.
- When the project cost is $0, the four summary cards show Project cost, Annual savings, 20-year savings and Energy reduction instead of payback and ROI (which read 0.0 on no-cost jobs). The payback and ROI rows are still in the table below.
- The cover leads with the annual savings ("Save $37,714 a year"), and its ceiling tiles show the energy reduction: the green share of the tiles matches the percentage.
- Light-bar rows under each page title vary (6 or 7 pills, mostly green). Each row is worked out from the proposal number and page, so re-running a proposal gives the same result.
- Long fixture lists and long terms flow onto extra pages automatically.
- A page it doesn't recognize is kept as plain text under "Additional information" and flagged, so nothing is dropped silently.

## How it works

| Path | Purpose |
|---|---|
| `index.html` | The web page |
| `js/parse.js` | Reads the old PDF's text (pdf.js) and finds each section by its content, not page number |
| `js/render.js` | Builds the branded pages from that data |
| `js/checks.js` | "Too full" and "missing figure" checks |
| `css/proposal.css` | Brand tokens and page layout (US Letter) |
| `assets/` | NOI logo files from the brand system |
| `vendor/pdfjs/` | Mozilla pdf.js 6.2.108 (Apache-2.0) |
| `tools/reformat.mjs` | Command-line version, for batches |
| `test/` | Tests (`node test/run.mjs`, no installs). The sample uses a real proposal's layout with the customer details replaced. |

If the proposal tool changes its layout, the parser may stop recognizing a section. The page will say so; send a sample PDF and update `js/parse.js`.

## Setup: publish the web page (free)

GitHub → this repo → **Settings → Pages** → Source: *Deploy from a branch* → Branch: `main`, folder `/ (root)` → Save. After a minute it's live at `https://jermy-noienergygroup.github.io/proposal-reformator/`.

The repo is public (GitHub Pages on a free account needs that). That's fine because the code holds no customer data; `.gitignore` blocks PDFs so a proposal can't be committed by accident.

## Command line (optional)

```
npm install
npx playwright install chromium     # or set CHROME_PATH to an installed Chrome
node tools/reformat.mjs "input.pdf" ["output.pdf"]
```

Prints which sections it found and anything to check. Needs internet for the brand fonts; offline it falls back to another font and says so.
