# Demo guide

From the project root, install dependencies and rebuild the benchmark before starting the backend.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python src/pipeline.py --input-dir ./coherent-clinical-data-csv --output-db outputs/clean.duckdb --report-out outputs/pipeline_report.json
.venv/bin/python -m scripts.start_studio --input-dir ./coherent-clinical-data-csv
```

In another terminal, run `cd frontend && npm install && npm run dev`. Open http://localhost:5173. Stop any older API on port 8000 first. The launcher writes the current Studio token to the ignored `outputs/.studio-token` file.

## Short demonstration

1. Open **01 Overview**. Show the **66** benchmark cohort and Normalization Ledger, then scroll to **Data quality intelligence** (`96` groups, `1,363,880` observations, `0 records modified`). Inspect `Hemoglobin A1c (4548-4, %)`, switch to `eGFR (33914-3)` in `mL/min` vs `mL/min/{1.73_m2}` to show unit separation and suppressed cells, and expand the fictional Isolation Forest explainer.
2. Open **03 Query Console**. Click **Official Cohort** (**66**), **Boundary: >= 5.7%** (**68**), and **Privacy Block (< 10)** (suppressed).
3. Open **Interpret a research question**. Show `Offline deterministic` vs `External AI (optional)` (honest status badge), click **Official benchmark cohort** from the recommended studies, click **Interpret locally**, review the JSON, click **Use this definition**, and run it (**66**). Download the receipt.
4. Open **04 Privacy Lab** and run the verification suite. Show the fictional 12 − 11 differencing example.

## Extended walkthrough

Start in Pipeline Studio. Authenticate before recording or pause while entering the token. Validate headers, enable date shifting, build a candidate, inspect the results and activate it. Show that the benchmark stays **66**. Open the clinical catalog, select RxNorm product 860975 or its metformin ingredient, and explain how product and ingredient filters differ.

The pipeline keeps source calendar dates, anchors eligibility at the first matching prescription and pseudonymizes IDs. The API checks distinct patient counts. Studio builds isolated artifacts and activates a validated pair. The offline interpreter translates supported clauses into reviewable filters. Its output passes through the same validated API as the form. Receipts tie filters and a released or suppressed result to the producing run.

The benchmark retains eight unmapped medication codes and four mixed-unit lab codes. Thresholding and within-funnel safeguards leave cross-query disclosure risks. Studio is local and single-process. Resetting the server restores the configured artifact pair.

If Studio reports disabled, restart with the launcher and reload. If authentication fails, use the token from the current launch. If a query is suppressed, demonstrate the null result and continue with the fictional Privacy Lab example.
