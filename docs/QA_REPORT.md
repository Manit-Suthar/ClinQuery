# Final acceptance report

Tested the final hotfix on macOS, Python 3.13, Node 24 and Chrome with Playwright Core. The preserved baseline `3de0f42` had 70 passing tests. Screenshots from before and after this pass are in ignored `outputs/polish/`. The automated retest captures are in `outputs/refinement/`.

## Observed results

| Area | Evidence |
| --- | --- |
| Regression | 82 pytest cases passed, including 12 new checks for confirmation and unsupported conditions. Coverage includes exact decimal and date boundaries, birthday, earliest prescription, distinct patients, duplicates, unknown patients, missing values, HMAC linkage, unit filtering, rare concepts, suppression, ML cache and AI screening. |
| Full input | Both CLI builds at baseline returned 66. The final Chrome retest rebuilt both modes and returned 66 each time. Reported durations were 20.802 s normal and 21.563 s shifted. The independent source checker counted 3,539 → 382 → 215 → 215 → 66. |
| Data quality | 1,891,032 input rows reconciled. All 1,249 rejected rows were duplicate observations. Verified 161 mapped products, 371,210 mapped rows and four mixed-unit codes by direct database aggregation. |
| Startup and import | Chrome began without a database, used the local ticket, displayed sample availability and disabled premature validation. It detected missing, unexpected, duplicate and missing-header inputs. A synthetic upload activated at 10. Malformed CSV processing failed and the previous benchmark stayed 10. |
| Upload boundary | Pytest exercised missing confirmation, traversal and archive names, incorrect lengths, header errors, total and individual limits, cleanup, one-time ticket replay, wrong origin and hosted denial with credentials. Full sample ingestion used the approved folder. Browser file selection was tested on small fixtures. |
| Quality analysis | After activation Chrome ran ML on the sample, saw 96 groups, changed the measurement selector and verified zero modifications. The shifted activation required fresh analysis. Statistical and ML disclosure tests passed. |
| Benchmark | Both browser builds displayed 66 and the paired comparison. Receipt download returned 66. A stale run received 409. |
| Research | All ten examples passed explicit review and direct execution in Chrome. Counts were 382, 1,516, 215, 1,356, 99, 66, 68, hidden, 64 and 1,667. Five typed variants passed. “Type prediabetes” prompted confirmation and returned 1,516 recorded diagnoses. The browser checked that interpretation made zero query calls and each explicit run made one. Edit filters retained the confirmed criteria. An unsupported question prompted clarification. External AI unavailable state verified. No live Gemini call. |
| Manual study | Catalog search found HbA1c. Two observations above 6% gave 1,308 in the downloaded receipt and independent SQL. An early screenshot recorded an intermediate animation value. Removed count interpolation and repeated acceptance. |
| Safety | CLI and Chrome passed all five isolated scenarios. Chrome tested suppression, fictional subtraction and overlap restriction. No synthetic privacy markers escaped the isolated checks. |
| Interaction | Chrome checked keyboard focus, disabled controls, a failed import, empty dataset, connection loss and reconnect. Screens captured at 1280 and 390 pixels. All six pages fit at 1024 and 390 pixels without document overflow. No unhandled page errors or unexpected console errors. Intentional HTTP and offline failures were excluded from console assertions. |
| Deployment rehearsal | Fresh virtual environment installed pinned requirements. npm ci and production Vite builds passed locally and with an example HTTPS API URL. Checked the hosted bundle for development API URL and secret-variable names. Local hosted-mode Uvicorn on the supplied port passed empty, mismatched and valid artifact checks, CORS allow and deny, 413 size rejection, Studio and ML restrictions and 66 on the verified pair. No cloud deployment or sustained load test. |

The one-page report was printed in Chrome at 11 pt on A4 and US Letter with 0.55-inch side margins and 0.45-inch vertical margins. Both PDFs had one page. Screenshots and PDFs are private local evidence in ignored `outputs/refinement/`. The browser runner captures `home.png`, `suggestion.png`, `prediabetes.png`, `import.png`, `quality.png`, `analysis.png`, `benchmark.png`, `explorer.png`, `manual.png`, `safety.png` and the mobile captures.

## Repeat locally

Install the [README](../README.md) dependencies, Chrome and the supplied sample first. Keep port 8181 free. Leave VITE_API_URL unset for this local build. The runner starts its own loopback service and uses disposable test data.

```sh
.venv/bin/python -m pytest -q
.venv/bin/python scripts/demo_bad_inputs.py
.venv/bin/python scripts/check_research.py --input-dir ./coherent-clinical-data-csv
npm --prefix frontend run build
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" playwright-core@1.66.1
PLAYWRIGHT_MODULE="$tools_dir/node_modules/playwright-core/index.mjs" .venv/bin/python -m scripts.acceptance
```

The runner expects the challenge sample and offline AI configuration. Its known answers are assertions only. The product computes results on the active dataset. Browser checks cover a representative workflow and do not certify accessibility, security or clinical performance.
