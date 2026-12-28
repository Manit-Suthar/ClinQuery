# AI log

Implemented the Phase 1 CLI and fictional-data tests using AGENTS.md and the supplied Phase 1 specification. The referenced implementation plan, cleaning rules and prior status document were absent. Executed pytest and the CLI against the supplied dataset, with local artifacts in ignored outputs/.

Phase 1 decision history supplied by the project owner includes replacing a DuckDB LEFT ANTI JOIN attempt with NOT EXISTS for orphan checking, deferring a separate React setup in favor of backend-first work and leaving the UI choice open. The current pipeline checks orphan references with Python dictionary membership. DuckDB stores and queries the clean clinical data. Python parses CSV records and SQLite tracks exact duplicates in memory. The pipeline does not use Pandas or Polars.

Phase 2 added accepted-row normalization counts, retained numeric labs independently of TYPE and stored age at medication start before shifting. An aggregate check of the unshifted patient table found zero February 29 birthdays, so the February 28 anniversary convention affected zero supplied patients.

Added and exercised five local API endpoints, a temporary fictional-data demo, response suppression and privacy tests. Rebuilt both real artifact pairs locally. The official query returned 66 in each mode. The demo rejected four faulty records and suppressed its small-cohort query.

Phase 3 added mixed-unit refusal and unit discovery, then built the React dashboard after the backend contract was in place. The bad-input endpoint runs the synthetic CLI in an isolated subprocess so its temporary database settings cannot redirect other API requests. The differencing example uses fictional ages. Read-only reconciliation verified the HbA1c duplicate and the optional-date and text counts documented in CLEANING_RULES.md. Frontend installation and build used a temporary copy to keep generated dependencies and build artifacts outside the repository.

Redesigned the React frontend after reviewing the FastAPI response fields. Replaced Recharts and the card layout with Swiss clinical typography, animated SVG streams, proportional cohort strips, a query console and an interactive privacy lab. Fontsource supplies local copies of the Google Fonts for offline presentations. Chrome testing of consecutive queries exposed an animation updating an unmounted result. Moved the count animation to Framer Motion values. Backend code, tests and data stayed outside this change.

Restored purposeful Lucide monoline icons and added public clinical reference guides, an interactive HbA1c ruler and a session comparison log. Kept the privacy preset at minimum age 150 and verified suppression in Chrome. The public reference bands and the query operator are displayed separately. A frontend-only ignore exception makes the reference module visible to Git while other files under src/data remain ignored.

Phase 4 used AI to draft the judge setup guide and report, check the privacy wording against HHS guidance and GDPR recital 26, and verify Markdown layout in Chrome. The assistant tested a fresh Python environment and a separate fictional cohort, ran pytest, the demo and the frontend build, and reviewed reachable Git history, tracked files and documentation. The review distinguished package integrity hashes from secrets and a diagram coordinate from a cohort result. Benchmark counts and the independent Python cross-check were taken from the earlier project verification.

The final audit read the official brief and measured the benchmark directly. The earlier implementation covered metformin only and kept incompatible units separate. The audit documented this partial normalization and deferred broader RxNorm enrichment and conversion until the mappings can be validated. It also found that the generic floating-point filter could round a decimal just above 5.7 to the boundary, the date offset could be recovered from the published pseudonym prefix, and the dashboard could combine two unrelated runs. The fixes share the official decimal predicate, derive a separate offset key and compare run IDs. The audit restricted code and unit inputs, removed raw profiler detail and restricted catalog units to groups of ten or more patients. Added a reproducible independent checker and regression tests for metadata, failed imports, run mismatches, boundary precision and date shifting. A Chrome offline-recovery assertion initially expected the tab selected before a full reload. The corrected smoke check expected the Overview tab after reconnect.

Verified RxNorm ingredient links and product properties rather than parsing source descriptions into clinical mappings. The offline registry includes explicit unmapped codes. For laboratory normalization, applied only the verified decimal globulin conversion and kept enzyme and renal quantities separate.

Used parameterized filters for the advanced engine and a Decimal comparator for arbitrary lab thresholds. Catalog labels are drawn from reviewed terminology. Kept rare availability outside the catalog regardless of terminology coverage.

Added Studio as an opt-in local interface to the existing pipeline. Selected opaque dataset IDs, a local authorization token and separate candidate directories to avoid exposing paths or interrupting active research. Activation lasts for the server session.

Built an anchored offline interpreter rather than sending reader questions to a model. Unsupported clauses now require clarification and raw question text is omitted from responses. The browser searches the returned clinical catalog locally.

Added receipts and safe progression. Removed the exact delta against the benchmark from the console because it could spotlight small differences. The fictional defense comparison illustrates tradeoffs rather than enabling a production policy. Chrome exercised a real shifted build and activation, interpretation, receipt download, suppression and the Privacy Lab.

The last browser pass revealed that registering one fixed DuckDB comparison function on every connection could collide during concurrent dashboard loads. Ordinary reads now register no comparison function. Numeric queries use a request-local name and finish consuming results before removing it. The concurrent regression test passed. Added Studio header preflight, symlink-path tests and recovery of the latest authorized in-session job. Shortened the report after the first Letter render ran to two pages.

Reproduced a disabled Studio on the user's running API. Replaced the manual environment setup in the main walkthrough with a local launcher and added UI setup feedback and a direct Overview action. The status route exposes only the enablement flag. The local token stays in an ignored file with owner-only permissions.

The acceptance sprint captured baseline and final screenshots in ignored output folders. Browser testing found a stale candidate display, unsafe receipt re-execution across runs and a missing HbA1c search alias. The UI now resets stale candidate status, the API checks the producing run on receipt export, and the catalog includes the reviewed alias. Replaced the overlong basic form with a primary action and advanced disclosure. Tested alternate and malformed candidates against an isolated synthetic API.

## Clinical intelligence and optional AI sprint

Implemented pure-NumPy Isolation Forest paired with Tukey IQR and Modified Z-score (MAD) baselines (`src/intelligence.py`), avoiding heavyweight dependencies (`scikit-learn` and `scipy` were not installed in the offline environment). Rejected the temptation to claim real-world accuracy/F1 without ground-truth anomaly labels; instead evaluated reproducibility and detection behavior on controlled synthetic fixtures. Preserved explicit separation of the 4 mixed-unit lab codes (`1742-6`, `1920-8`, `6768-6`, `33914-3`) and 8 unmapped RxNorm codes rather than forcing unverified mappings.

Added `src/ai_interpret.py` with a provider abstraction for optional Gemini REST interpretation (`httpx`, no SDK), local PII/SQL/prompt-injection screening, explicit user opt-in, strict clinical allowlist and Pydantic validation, and deterministic research recommendations. No `GEMINI_API_KEY` or `GOOGLE_API_KEY` was configured in the local environment, so live external AI verification remains explicitly marked blocked; all AI paths were tested with controlled mocked providers. Also fixed a dead temporary fetch statement left during initial drafting of `analyze_database`.

## Final audit & privacy hardening

During the final privacy audit, we identified that checking observation counts alone (`>= 10`) would not protect a subgroup or histogram bin where many observations belonged to `< 10` distinct patients, and that a single suppressed histogram bin or single suppressed agreement complement could be reconstructed by subtraction. Upgraded `src/intelligence.py` (`clinquery-iforest-v2`) with distinct-patient subgroup/bin checks, secondary histogram suppression, complementary agreement suppression, and `resource.getrusage` process peak RSS reporting. Also tightened `screen_question()` in `src/ai_interpret.py` from regex blocklisting alone to a conservative cohort-intent and approved-vocabulary gate.

## Final product refinement

Codex inspected the official brief, backend, browser behavior and existing tests. It replaced the initial answer screen with guided navigation, added secure local imports and repaired unsupported question phrasing. The first manual-query screenshot was misread as 1,282 during a count animation. A receipt and separate SQL aggregation agreed on 1,308. Removed numerical interpolation and added an explicit receipt assertion. The initial credential-free idea was constrained to a short-lived, single-use loopback launch exchange. Hosted administration stays disabled.

Codex checked the eight obsolete medication concepts against NLM historical definitions and excluded placebo ingredients. It retained separate enzyme and clearance units because matching labels alone cannot establish measurement equivalence. Optional Gemini was tested with doubles only.

## Submission handoff

Codex rewrote the manual and demo guides against rendered controls and checked platform documentation. A documentation draft incorrectly described SQLite as disk-backed. Reading the connection configuration confirmed in-memory deduplication. Corrected the README and report and reprinted both sizes. Deployment remains an owner decision.

## Final UI and research hotfix

Codex reproduced the technical diagnosis response and the rejected “type prediabetes” wording in Chrome. It added a direct plain-language review and preserved manual editing as an option. The confirmation explicitly distinguishes a diagnosis from a lab-based definition and a prescription from current drug use. The review initially continued to ask for confirmation after the result appeared. Changed it to show the applied interpretation on completion. Twelve regression cases and a full browser run checked that partial or ambiguous questions never trigger a count. No external clinical data or Gemini calls were used.

## Public demo preparation

Codex reused the existing fictional fixture and pipeline to avoid shipping a database or depending on free-tier persistence. Verified the hosted launcher over HTTP and retained the local launch workflow.
