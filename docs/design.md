# Why a second HTML file?

Imagine checking one bin after an inventory count. The reviewer needs the original quantities to investigate a difference. The person recounting needs an item and a location. Sending both people the same spreadsheet can reveal the number the counter is expected to find.

Recount Relay separates those roles at export time. The counter can open a fresh, editable file without installing an app or connecting to the reviewer's device. It contains no original count fields, even in hidden columns.

## Where the problem came from

- On [December 9, 2026, an inventory worker described comparing 4,225 part records](https://www.reddit.com/r/excel/comments/1ygqzo8/how_to_compare_large_inventory_files/). New and missing parts meant rows no longer lined up. The thread was marked solved. It is a useful example of the work a spreadsheet can do.
- A [December 11 worked example](https://www.reddit.com/r/excel/comments/1yi63b9/reconciling_two_csvs_in_excel_matching_totals_can/) shows that equal totals can hide differences by identifier. The sample here applies that idea to locations within a single item.
- A [December 10 account of counting parts in a plumbing shop](https://x.com/AizikZimerman/status/2130844979471794603) explains how quickly counts go stale when stock moves. That shop was working on automated weighing. A recount here still needs a person and a consistent cutoff.

These posts illustrate the problems. The offline worksheet is a design choice for this project. All data in the app and screenshots is fictional.

## Related work

[SheetCompare](https://github.com/debother/SheetCompare) compares tabular data broadly. [Stockroom](https://github.com/Victor-Wambua/stockroom) supports offline inventory sessions and merging counts from multiple devices. [StockCounts](https://stockcounts.com/variance-reviewer/) offers a blind CSV and a printable packet. [Warelium](https://www.warelium.com/inventory-reconciliation/) compares inventory by SKU and location.

The scope here is narrow. Start with two existing exports, see differences that cancel across bins, generate an independent, fillable HTML worksheet and return a file bound to that comparison. No hosted workspace, stock ledger or posting step is required.

## Matching rules

The [comparison engine](../src/core.mjs) indexes the exact pair of item and location strings. Blank keys are isolated. Only a user-selected sum can combine repeated keys. Decimal counts use integer millionths, so fractions such as 0.1 and 0.2 add exactly. An item qualifies for the offsets filter only if every location has an unambiguous quantity in both files, two or more locations changed and the signed changes sum to zero.

The [worker](../src/worker.mjs) parses the files and retains the indexed results. The main page requests 25 rows at a time. Parsing and indexing scale linearly with input size. A filter scans the results. Worksheet creation sorts the eligible keys by location, then item, in JavaScript code-unit order.

## Round trip

1. The reviewer hashes the original bytes of each export with SHA-256. A second digest covers the format identifier, both ordered hashes, the two column mappings and the summing setting.
2. The [build](../build.mjs) embeds an empty worksheet template. The reviewer fills it with the comparison digest and ordered pairs of item and location. No raw source rows go into the template.
3. The [worksheet](../src/sheet.js) returns JSON with `schema` set to `relay/1`, the `scope` digest and a `counts` array in task order. A blank is `null` and an explicit zero is `"0"`. Filters never change the order of this array.
4. Import checks the scope, length, values and any previously recorded counts before applying the batch. The digest is a consistency check. Anyone with a worksheet can edit an answer. Keep the return file intact and use a trusted handoff.

The app has no account, analytics, database, or background synchronization. Each generated file is a self-contained local web page. Browser download history and files on disk remain under the user's control.
