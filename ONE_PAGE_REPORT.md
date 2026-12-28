# ClinQuery · 66 qualifying patients

**How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?**

**3,539** patients → **382** with diabetes (SNOMED CT `44054006`, any date) → **215** started metformin → **215** aged ≥18 at earliest `START` → **66** with HbA1c (LOINC `4548-4`) strictly above 5.7% on a later calendar day. Each patient counts once.

Independent plain Python confirmed **66**. Changing only the boundary to ≥5.7% gave **68**. Allowing any date at >5.7% gave **70**. The later-day >6.5% query was **suppressed** (fewer than ten).

**Source.** Dumroo Hackathon 2026 Problem 3 supplies four synthetic CSVs from [MITRE’s Coherent Data Set](https://registry.opendata.aws/synthea-coherent-data/), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## From source records to the dashboard

Four CSVs → DuckDB pipeline + rejection ledger → privacy layer → FastAPI aggregate queries → React clinical UI

| Cleaning rule | Verified effect on the supplied data |
| --- | --- |
| Exact duplicates | Removed 1,249 observations, including one HbA1c (31,234 → 31,233). No other rejections. |
| Calendar dates | Normalized timestamps in 1,850,370 rows to YYYY-MM-DD without timezone conversion. |
| Drug names | Standardized 28,065 metformin rows. Other medications retain RxNorm codes. |
| Observation text | Cleared 108,308 free-text values while keeping their observation rows. |
| Blank optional dates | Kept 35,826 blanks as null. No death date was recorded for 2,000 patients, and 22,007 conditions and 11,819 medications had no recorded stop. |

## Privacy and disclosure risk

HMAC-SHA256 replaces patient IDs using `CLINQUERY_HMAC_KEY` or an ephemeral key per run. The pipeline never saves or logs the key. It strips direct PII, `ENCOUNTER` and `PAYER`. The private rejection ledger stores only `source_file`, `row_number` and `reason`. FastAPI suppresses cohort counts below ten and returns HTTP 400 for ambiguous lab units until the caller specifies one. The benchmark retains five mixed-unit test codes.

**Pseudonymization and suppression fall short of anonymization.** Retaining day-level dates fails HIPAA Safe Harbor, which covers 18 identifier categories and requires removing date details finer than year for individuals. Under GDPR, records remain personal data where a key or other available information permits reidentification. [HHS guidance](https://www.hhs.gov/hipaa/for-professionals/special-topics/de-identification/index.html) · [GDPR, recital 26](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)

The multi-query prompt inspired our **fictional 12-dot simulator**. Both queries pass, yet 12 − 11 reveals one person. Proposed defenses are overlap tracking with query budgets, rounding or bucketing, and calibrated differential privacy noise.

## Design choices and AI assistance

**Original features.** `--shift-dates` moves each patient’s dates together, including the precomputed eighteenth birthday (`adult_date`). Both runs returned **66**. The Query Console includes an ADA reference ruler, plain-English filters, JSON/cURL copying and a session log. [ADA HbA1c ranges](https://diabetes.org/about-diabetes/diagnosis)

**Scope.** The 24-hour sprint prioritized correctness, offline reproducibility, speed and explainability. We deferred full differential privacy, live RxNorm lookups across 371,210 prescriptions, multi-user login and predictive ML.

**AI assistance.** AI helped implement, test and redesign ClinQuery. We verified the profiler’s `LEFT ANTI JOIN` → `NOT EXISTS` fix, added `lab_unit` validation and clarified that clearing text preserves rows. Our February 28 birthday rule for February 29 births affected zero patients. DuckDB handles clinical queries, Python parses files and in-memory SQLite deduplicates rows. We avoided Pandas/Polars. Animated SVGs, thin `lucide-react` icons and reference guides replaced Recharts. [AI log](docs/AI_LOG.md)
