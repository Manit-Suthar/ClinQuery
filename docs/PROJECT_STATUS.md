# ClinQuery project status

Phase 1 is implemented in src/pipeline.py. The supplied data produced 66 qualifying patients. All 1,249 rejected rows were exact duplicate observations. Two parameterized pytest cases passed, covering shifted and unshifted runs on fictional records.

The database retains an allowlist of research columns. It omits encounter and payer identifiers, descriptions and nonnumeric observation text. Row numbers in rejection_rows count CSV records starting at 2 after the header. The rejections table and JSON contain grouped counts.

The adult_date column stores the eighteenth birthday, calculated before date shifting to preserve eligibility around leap years. February 29 birthdays use February 28 in a non-leap anniversary year.

## Phase 2

The research funnel on the supplied data is 382 diagnosed, 215 with metformin, 215 adults at first start, and 66 with a qualifying later HbA1c. The unshifted and shifted pipelines both returned 66, matching the independently reported Phase 1 result.

Install requirements.txt and start the local API with `python -m uvicorn src.api:app`. GET /health, /stats, /research-question and /codes and POST /query are implemented. CLINQUERY_DB and CLINQUERY_REPORT select a matching Phase 2 artifact pair. The defaults use outputs/clean.duckdb and outputs/pipeline_report.json. Regenerate Phase 1 artifacts before using the API.

In /query, diagnosis can occur on any date. Drug age and temporal filters use the earliest matching drug, or the earliest medication if no drug filter is supplied. Lab filters apply to the same observation. An omitted lab code allows any observation code. The comparison operator and value must be supplied together. Generic-name matching is case-insensitive.

The temporary synthetic demo passed all five checks. The pytest suite passed four cases. Next steps are the UI, one-page report and presentation demo.

## Phase 3

The React and Vite dashboard provides data quality, research funnel, query builder and privacy demo views. The overview counts all four inputs, including patient records, for 1,891,032 raw rows. The tiny-cohort preset uses a minimum age of 150 to exercise suppression. The one-page report and presentation remain next steps.

Run these commands from the project root in separate terminals.

```sh
.venv/bin/python -m uvicorn src.api:app
cd frontend && npm install && npm run dev
```

The UI uses VITE_API_URL or http://127.0.0.1:8000. Numeric comparisons require a lab code. GET /codes includes units. POST /query uses a sole unit automatically and requires a selection for mixed units. Suppressed responses withhold the count. Both /demo endpoints use fictional data. The differencing example illustrates disclosure risk, and its three defenses are proposals.

Six pytest cases passed. Chrome verified all four views, both presets and the synthetic checks.

## Frontend redesign

The four views now use Swiss editorial typography, open ledgers and Framer Motion. Custom SVGs replace the Recharts bars and metric cards. The pipeline lanes identify source tables. The readout gives exact row counts, and the cohort bars show each stage as a fraction of all accepted patients.

The query console previews the outgoing parameters, prompts for a unit on ambiguous results and covers suppressed queries with a redaction curtain. The privacy lab animates the synthetic audit and the fictional differencing example. Reduced-motion preferences are supported. The existing launch commands still apply.

Verification passed with npm install and npm run build in frontend/, six pytest cases and a production Chrome run against local FastAPI. Checks included 66 qualifying patients, small-cohort suppression, mixed-unit refusal and retry, all five audit checks, the three differencing steps, reduced motion and offline recovery.

## Clinical reference and query comparison

The four views now include monoline icons, source shares, cohort retention and fictional boundary and privacy examples. The console includes public coding guidance, a percent HbA1c ruler, five presets, JSON and cURL inspection and a five-query in-memory log. The ruler links to the ADA reference. Other lab and unit combinations use a neutral numeric readout.

The production build and six pytest cases passed. Chrome verified the live presets, slider and operators, copy controls, comparison log, suppression and privacy demos. On the supplied database, the official, inclusive and any-date queries returned 66, 68 and 70 respectively. Both the strict high cutoff and the age-150 privacy preset were suppressed.

## Phase 4 · Submission readiness

The [judge setup guide](../README.md) and [one-page report](../ONE_PAGE_REPORT.md) are ready for review. The report fit A4 and US Letter in a Chrome layout check using 11-point body text and half-inch margins. Markdown renderers may use different print settings.

A fresh Python 3.13 environment installed the pinned requirements and imported the API and test dependencies. One CLI invocation on a temporary folder with spaces in its name returned the expected 13 of 18 fictional patients, with zero rejected rows. Cleanup succeeded. All six pytest cases, the five synthetic demo checks and the frontend production build passed.

The local audit covered seven reachable commits, the Git index, tracked files and submission documents. No prohibited artifacts, credentials, local home paths, source patient IDs or hardcoded answers were detected. The numeric match in the pipeline visualization sets an SVG coordinate. The supplied-data results come from prior verified runs. The final check used temporary synthetic inputs and left the benchmark artifacts in place.

The documentation is ready for the author's final review and Git handoff. The remaining presentation task is to rehearse the dashboard walkthrough with the separately supplied dataset.

## Final engineering audit

The supplied benchmark returned 66 for both date modes, with 1,249 duplicate observations and zero other rejections. The new standard-library checker independently returned 66. Both API routes agreed on each database. The inclusive threshold returned 68, any-date mode returned 70, and the high-cutoff query was suppressed.

The audit fixed the official threshold parity, unexpected metadata retention, unsafe profiler detail, small unit groups in the catalog, and mismatched database/report detection. It also separated the date-shift key from the exported pseudonym. Rebuild earlier artifacts before the demo and restart the service after switching runs. Git ignores the source export and local outputs.

The benchmark still has five mixed-unit test codes. Metformin is the only drug with a generic name mapping. The brief’s broader normalization objectives therefore remain partial. Validating a versioned RxNorm ingredient map and the remaining units requires a separate terminology review. Suppression remains a local release control with a known differencing risk.

Verification passed for 29 pytest cases, the five-check bad-input demo, the Vite build and the Chrome usability checks across four views. Chrome printed the report as one A4 page and one US Letter page. On this Mac, the benchmark CLI took 19.73 s unshifted and 19.85 s shifted. Peak resident memory was about 586 MiB and 591 MiB respectively. For 30 in-process official POST requests per mode after one warmup, median latency was 15.5 ms unshifted and 15.0 ms shifted. The corresponding p95 values were 42.1 ms and 18.3 ms.

## Product evolution baseline and normalization

Baseline tag `clinquery-evolution-baseline-20261228` was pushed after 29 tests, the synthetic demo and the independent count passed. A pinned RxNorm registry maps 153 of 161 product codes. One reviewed globulin conversion normalized 10 observations. Both fresh pipeline builds returned 66 with the same 1,249 duplicate rejections. Thirty tests passed.

The expanded research API supports diagnosis ANY/ALL, exact decimal comparisons, medication ingredients, relative lab windows and minimum observation counts. The catalog publishes reviewed labels and thresholded availability. The official funnel withholds its stages when adjacent exact values would reveal a nonzero difference below ten. Thirty-one tests passed.

Pipeline Studio can build and activate a real candidate using the configured local root and a Studio token. It polls actual ingestion progress and preserves the active pair during builds. Browser integration passed the production build. Automated coverage includes authorization, invalid IDs and successful activation. Thirty-two pytest cases passed.

The offline interpreter handles complete, supported questions about type 2 diabetes, prediabetes, metformin age and HbA1c criteria. It returns a reviewable definition and never executes a query. The console also supports adding catalog concepts, editing advanced filters and saving session definitions. Thirty-eight tests and the production build passed.

Research receipts recompute the selected definition against a validated artifact pair and include run and schema versions. Receipt concepts must be publication-approved, and suppressed receipts contain no exact count. Advanced cohort progression withholds stages that differ from an already released count by one to nine patients. Privacy Lab compares threshold suppression, bucketing and overlap restrictions on its fictional example. Forty pytest cases and the production build passed.

### Final evolution verification

The final build processed 1,891,032 source records. It returned 66 unshifted and shifted, and the independent source checker returned 66. Both research routes and the interpreted official question agreed for both databases. The inclusive and any-date presets returned 68 and 70. The high-cutoff result was suppressed. The five bad-input checks and 42 pytest cases passed. The production Vite build passed.

On this Mac, CLI runs took 20.02 s and 20.38 s unshifted and shifted. Peak RSS was 617 MiB and 619 MiB respectively. An earlier timing sample spanned an interruption and was excluded in favor of the completed repeat. For 30 in-process POST requests per mode after one warmup, median latency was 15.42 ms and 15.65 ms, with p95 of 16.55 ms and 19.99 ms. Offline interpretation averaged 0.66 ms over 31 requests in-process. Native browser verification exercised real Studio activation, manual and interpreted research, JSON receipt download, suppression and Privacy Lab. The report fit one page on A4 and Letter.

An external interpretation provider remains deferred. Eight RxNorm product codes and four mixed-unit lab codes remain unresolved or separated. Studio uses local single-process jobs and session activation. This release has no multi-user privacy budget or predictive ML.

### Local Studio startup

The dashboard now links directly to Studio from Overview. Studio shows whether the server is configured, explains the one-command startup and presents validation and activation side by side. The launcher creates a private local token and starts FastAPI on loopback. The default-port dashboard and benchmark build were checked in Chrome.

### Acceptance and UI sprint

The QA sprint added guided studies and Studio lineage, persistent tab state, reviewed text examples and category-aware catalog search. Query receipts now reject a mismatched producing run. Explicit medication anchors are required for later-day timing. Chrome verified both benchmark modes at 66 and restored the normal dataset, including alternate and malformed fixture checks. The main browser retest passed 64 groups and pytest passed 49 cases. See the QA report, demo guide and manual guide.

## Clinical intelligence and optional AI sprint

Commit `925f63f` is preserved as the submission-ready baseline. Added:

- `src/intelligence.py` — pure-NumPy Isolation Forest (deterministic seed 42, 64 trees, 256 subsample) paired with Tukey IQR (1.5×) and Modified Z-score (MAD > 3.5) baselines across compatible `(code, unit)` lab groups. Advisory-only (`records_modified: 0`) with cell/histogram suppression (`< 10`) and run-ID cache invalidation.
- `scripts/run_intelligence.py` — local CLI generator producing aggregate-only `outputs/intelligence_report.json`. On the supplied benchmark: 96 eligible groups, 1,363,880 observations, 23 skipped (insufficient), 2 skipped (constant), 19.83 s wall-clock, 11.92 MiB peak Python memory.
- `src/ai_interpret.py` — optional Gemini REST provider abstraction (`httpx`, no heavy SDK) with local privacy screening, explicit opt-in, strict clinical allowlist and Pydantic validation, deterministic research recommendations, and guaranteed offline fallback. Live external AI verification remains blocked because no `GEMINI_API_KEY` or `GOOGLE_API_KEY` is configured in this environment; all AI paths are verified via controlled mocked providers.
- Frontend integration in the existing Swiss editorial design: `ClinicalIntelligence.jsx` (aggregate histogram with IQR fences, hatched suppressed cells, method comparison table, fictional Isolation Forest explainer) in Overview and enhanced `ResearchInput.jsx` (offline vs opt-in external AI toggle, provider status badge, deterministic recommendations) in Query Console.
- See [Clinical intelligence documentation](CLINICAL_INTELLIGENCE.md). All 62 pytest tests, synthetic bad-input checks, and Vite production build passed. Benchmark remains 66 unique patients.

## Final AI/ML audit & submission freeze

- **Privacy hardening (`clinquery-iforest-v2`)**: added distinct-patient subgroup and histogram bin thresholds (`>= 10` distinct patients AND `>= 10` observations), secondary histogram bin suppression (preventing single-bin subtraction from `numeric_count`), and complementary reconstruction protection (`consensus` vs `iforest_only`).
- **Conservative AI boundary**: `screen_question()` now enforces cohort-counting intent and approved clinical vocabulary locally before any external call, alongside blocklists for PII, SQL injection, named entities, and prompt injection.
- **Measured runtime & memory (`outputs/clean.duckdb`)**: 20.19 s total, 16.72 s ML, 0.06 s statistical baselines, 26.31 MiB Python peak allocation (`tracemalloc`), 194.06 MiB process peak RSS (`getrusage`).
- **Final regression**: 63 pytest cases passed, `demo_bad_inputs.py` passed 5/5, `check_research.py` returned 66, `npm run build` passed in 1.23 s. Feature freeze declared for submission.

## Final product refinement

Preserved b6658e0. The built app now starts on Home, opens local imports through a single-use launcher link, and supports validated four-file browser uploads, date protection, explicit activation and same-input benchmark comparison. Data Quality presents processing statistics and optional analysis. Challenge Benchmark runs on demand. Research Explorer offers reviewed questions or manual filters. Privacy & Safety runs five isolated checks.

Historical RxNorm definitions resolved the eight remaining products. The supplied data now has 161 mapped products and four deliberately separated mixed-unit tests. Both new CLI builds and the independent checker returned 66. Verified a ten-patient upload and failed replacement in Chrome. A clean Python install succeeded. Hosted mode disables administration, external interpretation and on-demand ML. No deployment was performed.

## Submission handoff

Implementation a036729 passed 70 tests and the complete scripted Chrome journey. The owner guides cover one-command local startup after build, alternate data, recovery, demonstration and later Vercel/Render configuration. Both print sizes fit one page. See [QA](QA_REPORT.md) and [deployment](DEPLOYMENT_GUIDE.md). Remaining owner actions include review, recording and submission. Live Gemini and hosted deployment remain unverified.

## Final UI and research hotfix

Baseline 3de0f42 is tagged clinquery-polish-baseline-3de0f42. The six pages now surface source volumes, processing steps, cleaning and analysis shortcuts, benchmark criteria, direct research review and safety controls. The offline parser asks for confirmation of minor corrections and preserves unsupported conditions by declining to execute them.

All 82 tests passed. The production build and Chrome journey passed, including all ten examples, five typed variants, confirmation before execution, privacy handling, receipts, mobile layout, upload and recovery, safety tests and 96 ML groups. Both benchmark modes and the independent checker returned 66. The alternate fixture returned 10. Four mixed-unit tests stay separate. No deployment or live Gemini verification.

## Public demo preparation

Added an opt-in hosted launcher that rebuilds the fictional test fixture at process startup. Verified public aggregate access, suppression, hosted restrictions, CORS and safety checks locally. Regression suite passed 82 tests, the production build passed and the independent local benchmark returned 66. Dashboard deployment and cloud memory remain unverified.
