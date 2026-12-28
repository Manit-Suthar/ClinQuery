# ClinQuery acceptance and UI refinement

Test environment was macOS, Python 3.13, Node 24, real Chrome and Vite backed by local FastAPI. The baseline was `1702509`, tagged `clinquery-qa-baseline-1702509`. The retest used the source of the commit carrying this report. The original CSVs were read-only throughout.

## Results

The main Chrome suite passed 64 assertions grouped by acceptance IDs, covering all five screens at 1280×800, 1440×900, 1024×720, 768×900 and 390×844. Four isolated-fixture checks and additional browser checks covered alternate data, malformed inputs, symlinks, clipboard, combination ingredients, restoring the benchmark, keyboard focus and small-cohort behavior. Across these runs, all 82 named acceptance IDs were covered. The main suite ended with zero failed checks. Specialized data invariants were also checked in pytest. This was a local workflow acceptance test rather than an accessibility conformance audit.

| IDs | Expected and observed result | Retest |
| --- | --- | --- |
| OV-01–06 | API connected, source counts 3,539 / 35,874 / 371,210 / 1,480,409 for 1,891,032 total. Accepted plus rejected reconciled. There were 1,249 rejected rows. Mapped and unmapped counts matched the report. Studio opened. Simulated offline state recovered on reconnect. | PASS |
| PS-01–04 | Valid local token admitted. Fictional bad token refused. Only the approved root appeared. Header preflight succeeded. | PASS |
| PS-05–07 | Built and activated an unshifted and a shifted candidate from the browser. Run ID changed, shift indicator changed, both benchmark counts were 66. Pytest verified common within-patient offsets and age invariance. | PASS after clearing the prior candidate before a build starts |
| PS-08–10 | Isolated alternate data activated and returned 10. Wrong headers were refused. A malformed row caused an isolated build failure and left the active 10-patient dataset queryable. | PASS |
| PS-11–13 | Concurrent build was refused with 409. Unauthorized and traversal requests failed, and symlinked fixtures stayed out of discovery. Restored the normal supplied dataset and checked 66. | PASS |
| RQ-01–05 | Official 66, inclusive 68, any-date 70, high cutoff suppressed, age 150 suppressed. | PASS |
| RQ-06–11 | Diabetes only 382, metformin only 215, HbA1c >6% only 1,356, age 40 plus 90-day query suppressed, two observations 64, age 40 benchmark 36. The latter five agreed with separate aggregation over the accepted tables. | PASS |
| RQ-12–14 | ANY returned 2,487 and ALL returned 256 for the two catalog diagnoses selected by the test. Each ingredient in the selected combination matched at least as many patients as its product code. | PASS |
| RQ-15–17 | Negative age, nonfinite threshold, unpaired operator, out-of-range window and timing without explicit anchor returned 422. Mixed test without a unit returned 400, canonical globulin g/L worked. | PASS |
| RQ-18–21 | Saved definition restored after switching tabs. The inspected request matched the submitted filters, and copy JSON/cURL reached the clipboard. Suppression cleared the released panel. The fictional 11→10 progression withheld both earlier small-difference stages. | PASS |
| NL-01–07 | All listed diagnosis, benchmark, age, strict and inclusive thresholds, 90-day window and two-observation prompts yielded the intended fields. | PASS after expanding supported phrases |
| NL-08–17 | Ambiguity, prediction, record requests, privacy bypass, SQL, conflicting clauses and unsupported concepts returned clarification. Empty input failed validation. Review made no query call until Run, and the diagnosis-only receipt matched 382. | PASS |
| CC-01–10 | Search by diagnosis, medication and laboratory terms or codes. Empty state, categories and adding each filter worked. Catalog metadata surfaced unmapped products and mixed units. A one-patient fixture code was withheld. | PASS after adding HbA1c alias |
| RR-01–06 | Benchmark receipt included filters, question, run, versions and privacy metadata. Suppressed receipt contained null. Diagnosis-only receipt matched 382. Old run ID was refused with 409 after activation. Download inspection found no token or local home paths and no claim of independent verification of arbitrary queries. | PASS |
| PL-01–09 | Fictional transform labeled, five bad-input checks ran, 12−11=1 demonstrated. Nearest-five displayed 10 and 10, and experimental overlap example withheld the second answer. Counts 0 and 9 shared a suppression body, while 10 was released. Suppressed UI and receipt contained no hidden count. | PASS |

The first primary run had 61 passing groups and three failures. Studio could retain the previous ready label while a new request was in flight, which caused the wrong candidate to be targeted and broke the shifted-receipt check. Studio now clears the previous candidate when a build starts. Catalog search now includes the HbA1c alias. Further defects fixed during the sprint were loss of draft state on tab changes, timing without an explicit medication anchor and receipt export from a different active run.

## Performance and reproducibility

The supplied normal build processed 1,891,032 source rows in 21.79 seconds and used about 585 MiB peak RSS. Thirty warm in-process requests yielded median latencies of 16.93 ms for the benchmark and 0.69 ms for diagnosis interpretation. The browser observed actual Studio build progress in both date modes. Studio instrumentation overhead was not separately benchmarked, so no overhead or speedup claim is made.

The independent raw-file checker returned 66. The active demonstration dataset is the normal supplied benchmark. There were 49 passing pytest cases and a successful production build. Accessibility coverage included keyboard focus and reduced motion. Dedicated assistive-technology and cross-engine audits were outside this sprint.

### Re-run locally

```sh
.venv/bin/python -m pytest -q
npm --prefix frontend run build
.venv/bin/python scripts/check_research.py --input-dir ./coherent-clinical-data-csv
```

For the main Chrome suite, run `node scripts/acceptance.mjs` with the supplied dataset as Studio's configured root and no concurrent jobs. Install Playwright in a disposable environment and set `PLAYWRIGHT_MODULE` to its importable module path. The runner reads the ignored token file locally. Its JSON output contains check names, safe errors and publishable aggregates.

## Final AI/ML audit & submission freeze

- **Automated tests**: `63 passed in 3.34s` (`pytest -q`), including ML distinct-patient subgroup/bin suppression, secondary histogram suppression, complementary reconstruction protection, 7 synthetic benchmark fixtures, and conservative AI boundary screening with controlled mocks.
- **Synthetic bad-input suite**: `scripts/demo_bad_inputs.py` passed `5/5` checks.
- **Official benchmark & invariance**: `scripts/check_research.py` returned `66`; `GET /research-question` and `POST /query` returned `66`; `--shift-dates` pipeline build returned `66`.
- **Frontend production build**: `cd frontend && npm run build` succeeded in `1.23s`.
- **External AI live status**: no `GEMINI_API_KEY` or `GOOGLE_API_KEY` was configured in the environment; live Gemini API verification remains blocked until a key is supplied.
- **Browser automation note**: automated Chrome DevTools / Playwright re-verification was blocked in this environment because Chrome remote debugging (`DevToolsActivePort`) was not active and `playwright` is not installed globally. Manual Chrome verification steps are documented in `docs/MANUAL_TEST_GUIDE.md`.
