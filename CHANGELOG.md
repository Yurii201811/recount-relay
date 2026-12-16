# Changelog

## Unreleased

- Resume a blind count from a previously downloaded JSON file. Preview the
  change, keep existing entries and jump to a blank or conflicting task.
  The `relay/1` format remains compatible with v0.1.1.
- Fix local file reads in WebKit for the sample, inventory exports and returns.
  Exercise the offline handoff in Chromium, Firefox and WebKit in CI.

- Show the number of outstanding recounts in the review summary after partial
  or complete returns. A disagreement counts as a completed recount.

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

[0.1.1]: https://github.com/Yurii201811/recount-relay/compare/v0.1.0...v0.1.1
