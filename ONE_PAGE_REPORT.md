# ClinQuery · 66 qualifying patients

**How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?**

3,539 patients → 382 with type 2 diabetes (SNOMED 44054006, any date) → 215 prescribed metformin → 215 adults at earliest start → **66** with HbA1c (LOINC 4548-4) strictly above 5.7% on a later calendar day. Each person counts once. The independent Python checker and date-protected run also returned **66**.

## Design and data quality

Python validates four CSVs record by record. SQLite tracks exact duplicates in memory. DuckDB persists linked tables for repeated SQL queries. FastAPI serves aggregate counts to React. Researchers confirm criteria in plain language before execution. A recorded prediabetes diagnosis stays distinct from a lab threshold. A private ledger accounts for removed rows by file, record number and reason.

| Supplied synthetic export | Outcome |
| --- | --- |
| 1,891,032 rows | 1,889,783 retained and 1,249 duplicate observations rejected |
| Dates | 1,850,370 rows normalized without timezone conversion, 35,826 optional blanks retained |
| Medication | 161 products mapped across 371,210 prescriptions using current and historical RxNorm |
| Labs | 108,308 text values cleared while retaining rows, 10 globulin results converted to g/L |

Four lab codes retain separate units because enzyme equivalence is unverified and absolute clearance differs from indexed clearance. New medication codes may need review.

## Privacy and verification

The pipeline removes direct identifiers and replaces patient IDs with keyed HMAC-SHA256 pseudonyms. Optional shifts preserve within-person intervals and original age eligibility. Linkage remains possible. Five isolated tests verified rejection of wrong units, impossible dates, unknown patients and nonnumeric HbA1c, plus suppression of a rare query.

Counts below ten are hidden. Two permitted counts of 12 and 11 can still expose one person. A public service would need authenticated query histories, overlap controls and a privacy budget. We deferred these to keep the prototype local and reproducible.

## Original work and AI use

A syntactically valid measurement can still be unusual. This motivated a NumPy Isolation Forest compared with IQR and median deviations across 96 compatible groups. Aggregate flags support review, with no automatic edits or clinical validation claim.

AI assisted implementation and tests. We corrected invalid anti-join syntax, rejected unverified unit merging and removed number animations after a screenshot captured an intermediate count. Chrome verified ten offline examples. Optional Gemini was tested with mocks only. [AI log](docs/AI_LOG.md)

Synthetic data adapted from [MITRE’s Coherent Data Set](https://registry.opendata.aws/synthea-coherent-data/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
