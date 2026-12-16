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

The main page reads the selected files asynchronously and transfers their byte buffers to the [worker](../src/worker.mjs). A disk copy of the app in WebKit could start the worker but failed to read files inside it. If another comparison replaces the worker while a file is loading, the old read is discarded. The worker hashes the original bytes, parses the files and retains the indexed results. The main page requests 25 rows at a time. Parsing and indexing scale linearly with input size. A filter scans the results. Worksheet creation sorts the eligible keys by location, then item, in JavaScript code-unit order.

## Round trip

1. The reviewer hashes the original bytes of each export with SHA-256. A second digest covers the format identifier, both ordered hashes, the two column mappings and the summing setting.
2. The [build](../build.mjs) embeds an empty worksheet template. The reviewer fills it with the comparison digest and ordered pairs of item and location. No raw source rows go into the template.
3. The [worksheet](../src/sheet.js) returns JSON with `schema` set to `relay/1`, the `scope` digest and a `counts` array in task order. A blank is `null` and an explicit zero is `"0"`. Filters never change the order of this array.
4. Import checks the scope, length, values and any previously recorded counts before applying the batch. The digest is a consistency check. Anyone with a worksheet can edit an answer. Keep the return file intact and use a trusted handoff.

## Resuming without a second format

The worksheet uses the same JSON for a personal checkpoint and a return to the reviewer. [Shopify](https://help.shopify.com/en/manual/inventory-and-locations/inventory-counts/creating-inventory-counts) already supports pausing counts, and Stockroom can combine results from multiple phones. This workflow keeps the blank sheet and a saved return portable without an installation or shared login.

[Restore](../src/resume.mjs) compares the scope and array length, then checks every value before proposing a change. It fills only blanks. Equivalent quantities such as `"1.20"` and `"1.2"` agree to the millionth. Existing spelling is preserved. A conflict discards the entire proposal, including any earlier blank entries it could have filled. A preview reports the number of changes without showing saved values. Only confirmation applies the proposal.

This protects against mixing up comparisons. It cannot tell whether a saved return belongs to the person opening it or whether stock has moved. Each counter should keep their own checkpoints private. When there are several counters, the reviewer combines returns in the main app.

The app has no account, analytics, database, or background synchronization. Each generated file is a self-contained local web page. Browser download history and files on disk remain under the user's control.
