# Recount Relay

[![Test](https://github.com/Yurii201811/recount-relay/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/Yurii201811/recount-relay/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-216447.svg)](LICENSE)

Compare two inventory exports, give a second person a blind recount worksheet and check the counts they send back. Both people work offline in a browser. Each needs just one HTML file.

[**Try the sample**](https://yurii201811.github.io/demos/recount-relay/) · **[Download Recount Relay](https://github.com/Yurii201811/recount-relay/releases/latest/download/Recount-Relay.html)** · [Release notes and checksum](https://github.com/Yurii201811/recount-relay/releases/latest) · [Why this workflow](docs/design.md)

**Using v0.1.1?** After importing counts, use **To recount** for the remaining rows. The headline in that version can still show the original total. If opening a local copy fails in WebKit, try Chromium or Firefox. The [development build](#development) fixes both issues and adds [worksheet recovery](#pause-a-count-and-return-later).

![Inventory comparison showing four quantity changes, one added item, one missing item and a repeated key](docs/comparison.png)

One part is down six units in bin A-01 and up six in B-03. A total by item would hide both changes. The two counts alone cannot tell you what caused them.

## Try a recount in two minutes

1. Save **Recount-Relay.html** and open it in a current desktop browser with JavaScript enabled. The [before](examples/before.csv) and [after](examples/after.csv) samples open automatically.
2. Choose **Show locations**. Open either row for item `00142` to see which records produced the difference.
3. Choose **Create blind worksheet → Download worksheet**. This includes all six eligible differences, even when the screen is filtered. The repeated key stays out until you review it.
4. Open the new HTML file in a browser. Enter `42` for `00142` at `A-01`, leave the rest blank and choose **Download counts**.
5. Back in Recount Relay, choose **Import counts** and select the JSON file. The row should say **Agrees with after**. Use **To recount** to see the five outstanding rows.

<details>
<summary>See the development worksheet at phone width</summary>

<img src="docs/worksheet.png" width="340" alt="Blind recount worksheet with two quantities entered by the counter and four blank fields">

</details>

## Pause a count and return later

Use a worksheet created with the [development build](#development). There is no automatic save.

1. Choose **Download counts** before a break. Keep the blank worksheet HTML and the downloaded JSON together.
2. Reopen the HTML, choose **Resume from file** and select your own saved JSON. Check how many entries it will fill. Choose **Restore counts** or cancel without changing the sheet.
3. Choose **First blank** to jump to the first uncounted item, even on another page. Zero means the bin was empty. A blank means you have not checked it yet.
4. Download your counts again before closing and send the new JSON to the reviewer.

Already entered counts stay in place. A different value, invalid entry or mismatched file stops the whole restore. **Show task** takes you to the affected row. If a count might have changed during the break, recheck the bin before sending the result.

A new worksheet for the exact same comparison can resume a return from v0.1.1. The original v0.1.1 worksheet cannot import a file. The reviewer can still read returns from either version. Keep other people’s counts away from the counter to preserve an independent check.

## Compare your own inventory

Choose **Compare your files**, select a before and after export and check the columns. Headers can differ between files. Map an item ID and quantity in each. Map a location on both sides when the same item appears in several bins.

| What you see | What to check |
| --- | --- |
| Changed | The displayed difference is after minus before. Quantities use exact decimal arithmetic. |
| Added or missing | The key appears in only one file. An absent record has no assumed quantity. |
| Review | A blank key, invalid quantity or repeated key needs a decision. Open the row for record numbers. |
| Offsets | An item has equal and opposite changes across fully matched locations. Recheck the individual bins. |
| Unchanged | The quantities match for that key. Other columns are outside the comparison. |

**Sum repeated rows** is off by default. Enable it only when repeated keys represent separate quantities you intend to add. To compare totals across locations, omit the location mapping on both sides and enable summing. Use the same unit and cutoff in both files.

### Files and limits

- Use UTF-8 CSV or TSV with unique headers. Empty lines are skipped. The parser checks the first nonempty record for commas, semicolons or tabs. When it finds several candidates, it checks up to 12 records for consistent column counts. If the choice is still ambiguous, quote any field containing separator characters. Export Excel workbooks as CSV first.
- IDs are text. Spaces, case and leading zeros matter. Use a decimal point without thousands separators, up to 18 integer digits and six fractional digits. Recounts must be nonnegative.
- Each input supports up to 24 MiB, 150,000 data records, 2,048 columns and 3 million cells. IDs and locations are limited to 256 characters. Available device memory still matters.
- **Export CSV** includes every page matching your current filter and search. Import ID columns as text in your spreadsheet to keep leading zeros. The report prefixes potentially formula-like text with an apostrophe.

### Sharing and recovery

Only share the **blind-recount** HTML with the counter. It includes IDs, locations and a comparison fingerprint. It omits the original quantities, private columns and filenames. The set of items selected for rechecking can itself be sensitive. Keep all files private.

Counts stay in memory. Download the return JSON before closing the worksheet. You can import several partial returns. A conflicting count stops that import without changing the previous results. After closing the reviewer tab, reopen the same app version, load the original files in their original order, repeat the column settings and import the saved returns.

The fingerprint detects a mismatch with the original exports or settings. It cannot authenticate a counter or establish that a count is correct. Review the results before making adjustments. This tool never updates a stock system.

## Development

Node.js 22 or later is required for development. The build and unit tests use Node's standard library. Playwright is used only for browser tests.

```bash
npm ci --ignore-scripts
npm test
npm run build
npx playwright install --only-shell chromium
npm run test:browser
```

To run the same offline test with the two other browser engines used by CI, run these commands on macOS or Linux.

```bash
npx playwright install firefox webkit
RECOUNT_BROWSER=firefox npm run test:browser
RECOUNT_BROWSER=webkit npm run test:browser
```

The result is `dist/Recount-Relay.html`. The [offline browser test](tests/browser.mjs) opens that file directly, checks a full worksheet exchange and compares two synthetic exports of 100,000 rows each. [Implementation notes](docs/design.md) describe the matching rules and return format.

[Report a problem using fictional examples](https://github.com/Yurii201811/recount-relay/issues/new) · [MIT license](LICENSE)
