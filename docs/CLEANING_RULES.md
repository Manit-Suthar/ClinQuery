# Cleaning rules

The unshifted and shifted runs used the same four input files. Counts below are rows.

| Source | Read | Accepted | Rejected |
| --- | ---: | ---: | ---: |
| patients.csv | 3,539 | 3,539 | 0 |
| conditions.csv | 35,874 | 35,874 | 0 |
| medications.csv | 371,210 | 371,210 | 0 |
| observations.csv | 1,480,409 | 1,479,160 | 1,249 |

- A file must contain its required headers without repeated names. Invalid headers or unreadable CSV syntax fail the run. A record with the wrong number of fields goes to the rejection ledger.
- Within each file, compare every parsed field before normalization. Process the first occurrence and reject subsequent exact matches. All 1,249 rejections were duplicate observations.
- Reject blank patient identifiers, references to unknown patients and conflicting records for an already accepted patient identifier. Load patients first.
- Parse dates as written and discard time and offset. Reject impossible dates and empty required dates. Retain blank STOP and DEATHDATE as SQL NULL. Across accepted records, 1,850,370 rows had a timestamp normalized and 35,826 had an optional date retained as NULL.
- Map RxNorm 860975 or a description containing the whole word “metformin”, case-insensitively, to the generic name metformin. This mapped 28,065 rows. Other drugs remain searchable by code.
- Require finite decimal values and percent units for HbA1c code 4548-4. Trim unit whitespace before comparison. All 31,233 accepted HbA1c rows passed. Compare with 5.7 before converting to floating point for the official question.
- For other observations, retain numeric value strings regardless of TYPE, along with their original units. Replace nonnumeric or nonfinite values with NULL while retaining the observation. This cleared 108,308 nonempty values. Dynamic numeric comparisons use DuckDB DOUBLE and assume compatible units for the selected measurements.
- Normalization counts measure accepted rows touched by each rule. One row may contribute to several rules. Rejected rows each receive their first applicable reason. The private ledger uses CSV record numbers counting the header as record 1.
- Calculate age on the source drug start date, before optional shifting. A February 29 birthday reaches its anniversary on February 28 in a non-leap year. The supplied patients file had zero February 29 births.
- Count each diagnosed patient once. Use the earliest metformin start, require age at least 18 that day, and require at least one qualifying HbA1c on a later calendar day. A diagnosis on any date qualifies.
