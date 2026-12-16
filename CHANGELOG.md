# Changelog

## [0.1.2] - 2026-12-16

### Added

- Resume a blind count from your own saved JSON. Preview the changes before filling blanks, preserve existing entries and jump to the first blank or a conflicting task.
- Restore counts saved with v0.1.1 in a new worksheet for the same comparison. The `relay/1` format is unchanged.

### Fixed

- Show the number of outstanding items after a partial or complete return. A count of zero and a count that disagrees with the export both count as completed work.
- Open the sample, inventory exports and returned files reliably from a local HTML file in WebKit.

## [0.1.1] - 2026-12-16

### Fixed

- Detect tabs and semicolons after leading empty lines, including files with a UTF-8 byte order mark.
- Check quoted field boundaries and the width of later records when punctuation in a header resembles a separator. Ambiguous files now explain how to quote the affected fields.
- Use singular labels for a single row or source record.
- Keep validating all records, including those after the sample. The worksheet format and comparison fingerprint are unchanged.

## 0.1.0

- Compare two local CSV or TSV exports by item and optional location.
- Investigate offsetting changes, repeated keys and missing items using source record numbers.
- Create an offline blind worksheet and import partial returns into the matching comparison.
- Export the filtered review as CSV with counts and outcomes.

[0.1.2]: https://github.com/Yurii201811/recount-relay/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/Yurii201811/recount-relay/compare/v0.1.0...v0.1.1
