# ClinQuery · 66 qualifying patients

**How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?**

**3,539** patients → **382** with diabetes (SNOMED CT `44054006`, any date) → **215** started metformin → **215** aged ≥18 at earliest `START` → **66** with HbA1c (LOINC `4548-4`) strictly above 5.7% on a later calendar day. Each patient counts once.

Independent Python confirmed **66**. The inclusive boundary gave **68**, any date gave **70**, and the later-day >6.5% cohort was suppressed.

**Source.** Dumroo Hackathon 2026 Problem 3 supplies four synthetic CSVs from [MITRE’s Coherent Data Set](https://registry.opendata.aws/synthea-coherent-data/), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## From source records to the dashboard

Four CSVs → DuckDB pipeline + rejection ledger → privacy layer → FastAPI aggregate queries → React clinical UI

| Cleaning rule | Verified effect on the supplied data |
| --- | --- |
| Exact duplicates | Removed 1,249 observations, including one HbA1c (31,234 → 31,233). No other rejections. |
| Calendar dates | Normalized timestamps in 1,850,370 rows to YYYY-MM-DD without timezone conversion. |
| Drug names | Mapped 153 of 161 RxNorm products (370,841 of 371,210 rows). There were 51,302 combination rows. |
| Observation text | Cleared 108,308 free-text values. Converted 10 globulin results to g/L. |
| Blank optional dates | Kept 35,826 nulls (2,000 death dates, 22,007 condition stops and 11,819 medication stops). |

## Privacy and disclosure risk

HMAC-SHA256 replaces IDs with an environment or ephemeral key. The pipeline strips direct PII, encounters and payers. The private ledger records file, row and reason. FastAPI suppresses counts below ten and small funnel differences. Four test codes still require explicit unit selection.

**Pseudonymization and suppression fall short of anonymization.** Day-level dates fail HIPAA Safe Harbor. Under GDPR, linkable pseudonymous records remain personal data. [HHS guidance](https://www.hhs.gov/hipaa/for-professionals/special-topics/de-identification/index.html) · [GDPR, recital 26](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)

The **fictional 12-dot simulator** shows how 12 − 11 reveals one person despite both counts passing. It compares bucketing and overlap limits. Differential privacy remains future work.

## Design choices and AI assistance

**Original features.** `--shift-dates` moves each patient’s dates together, including the precomputed eighteenth birthday (`adult_date`). Both runs returned **66**. Pipeline Studio builds and validates a candidate before activation. The console offers an offline question interpreter and a versioned research receipt.

**Scope.** The sprint prioritized correctness, offline reproducibility, speed, and explainability, adding advisory-only unsupervised anomaly detection (Isolation Forest + IQR/MAD) and an opt-in external AI interpreter boundary while deferring full differential privacy and multi-user authentication.

**AI assistance.** AI helped implement and test ClinQuery. We corrected `LEFT ANTI JOIN` to `NOT EXISTS`, required explicit mixed units and clarified that clearing text preserves rows. The leap-day anniversary rule affected zero benchmark patients. DuckDB queries, Python parses and SQLite deduplicates. Animated SVGs replaced Recharts. [AI log](docs/AI_LOG.md)
