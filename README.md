# ClinQuery

ClinQuery turns four clinical exports into a local research database and explains how each rule changes a patient count.  
Judges can reproduce the result, compare thresholds and explore privacy risks with fictional data.

**Flow** — Four CSVs → DuckDB pipeline and rejection ledger → privacy layer → FastAPI → React dashboard

[One-page submission report](ONE_PAGE_REPORT.md) · [Cleaning rules](docs/CLEANING_RULES.md) · [Privacy design](docs/PRIVACY_DESIGN.md) · [AI log](docs/AI_LOG.md)

## Run locally on macOS or Linux

Start in the repository root, the directory containing `requirements.txt`. The verified setup used Python 3.13 with `venv`, Node.js 24 and npm. Install these first. On Linux, the Python distribution may package `venv` separately. Dependency installation needs an internet connection.

### 1. Install Python dependencies

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

The commands use the virtual environment directly. You can run the [synthetic checks](#synthetic-checks) now, even without the clinical dataset.

### 2. Build the local database

**The clinical dataset is supplied separately.** Use the four-file Dumroo Problem 3 export from MITRE’s Coherent Data Set. The brief identifies its license as CC BY 4.0. Any folder with the same four-file layout also works. Match the filenames and header capitalization. Additional columns are allowed.

| File | Required headers |
| --- | --- |
| `patients.csv` | `Id`, `BIRTHDATE`, `DEATHDATE` |
| `conditions.csv` | `PATIENT`, `START`, `STOP`, `CODE` |
| `medications.csv` | `PATIENT`, `START`, `STOP`, `CODE`, `DESCRIPTION` |
| `observations.csv` | `PATIENT`, `DATE`, `CODE`, `VALUE`, `UNITS` |

Use ISO dates or timestamps. The pipeline preserves the calendar day as written. The `STOP` and `DEATHDATE` headers are required even when their values are blank.

Replace `./data` with your input folder. Keep the quotes for paths containing spaces. One command creates the output directory and writes the pair that FastAPI reads by default.

```sh
.venv/bin/python src/pipeline.py --input-dir "./data" --output-db outputs/clean.duckdb --report-out outputs/pipeline_report.json
```

- Append `--shift-dates` to apply one consistent day offset per patient. The pipeline computes age and the eighteenth birthday before shifting.
- For stable pseudonyms across runs, supply `CLINQUERY_HMAC_KEY` through your private environment. Otherwise the CLI generates a random key for that run. The pipeline never saves or logs it.
- The CLI writes its result to `research_count` in the JSON report. The report contains exact local counts, including small results. Keep the inputs, database and report private. Rerunning with the same destinations replaces both files. Stop the API before rebuilding or switching artifacts. The dashboard checks the database and report run IDs. Rebuild artifacts produced before run IDs were introduced.

### 3. Start FastAPI in terminal one

```sh
.venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --no-access-log --no-proxy-headers
```

Leave the process running. Open [API health](http://127.0.0.1:8000/health) to check connectivity or [API docs](http://127.0.0.1:8000/docs) to try the endpoints. For custom output paths, set `CLINQUERY_DB` and `CLINQUERY_REPORT` to files from the same run before starting the server.

### 4. Start React in terminal two

From the repository root in a second terminal, run

```sh
cd frontend && npm install && npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite prints the selected port if that port is busy. The UI connects to `http://127.0.0.1:8000` unless you set `VITE_API_URL`. Keep both services on loopback for this local demo. Press Ctrl+C in each terminal to stop them.

## Judge walkthrough

| Dashboard tab | What to try |
| --- | --- |
| 01 Overview | Select a source to see raw share, accepted rows and rejections. Check the normalization ledger. |
| 02 Research Cohort | Step through the funnel and compare the fictional same-day and exact-threshold examples. |
| 03 Query Console | Run Official Cohort, Boundary and Timing. Compare results in the session log, inspect the request and try Privacy Block. |
| 04 Privacy Lab | Run Verification Suite, then compare minimum-count release with bucketing and overlap checks on the fictional dataset. |
| 05 Pipeline Studio | Validate an approved folder, build a candidate, review the report and activate it. |

The supplied benchmark produced **66 unique patients**. Different inputs can produce different results. The query API suppresses cohorts below ten, including zero. A suppressed result gives no exact count. Processing statistics count rows and can include small values.

## API reference

| Route | Response |
| --- | --- |
| `GET /health` | Service status |
| `GET /stats` | Table volumes, rejection summaries, normalization counts and date-shift state |
| `GET /research-question` | Official count and stage counts, or suppression if any stage is below ten |
| `GET /codes` | Common diagnosis, medication and lab choices. A lab unit is listed only if at least ten patients have that unit. |
| `POST /query` | Distinct patient count or suppression. Send `lab_unit` when a lab code has multiple units or the API returns HTTP 400. |
| `GET /catalog` | Thresholded diagnoses, product and lab codes, reviewed labels, ingredients and publishable units |
| `POST /interpret` | Offline interpretation and a definition for review |
| `POST /research/progression` | Cohort stages with small differences withheld |
| `POST /research/receipt` | Re-executed result with approved filters, run and version metadata |
| `GET /demo/bad-inputs` | Five checks on temporary fictional data |
| `GET /demo/differencing-attack` | Fictional cohort subtraction and possible defenses |
| `GET /intelligence/summary` | Cached aggregate anomaly report for the active dataset run (or `not_run`) |
| `POST /intelligence/analyze` | Run pure-NumPy Isolation Forest + IQR + MAD analysis (advisory only, zero records modified) |
| `GET /interpret/status` | External AI provider configuration status (never exposes API keys) |
| `GET /recommendations` | Deterministic, approved research question templates |

## Independently verify the benchmark

Run this standard-library checker against the four source files. It validates the research count without the pipeline or DuckDB. Use it on the supplied benchmark. Input cleaning and rejection accounting belong to the main pipeline.

```sh
.venv/bin/python scripts/check_research.py --input-dir "./data"
```

## Synthetic checks

Run either command from the repository root after installing the Python dependencies. Each uses temporary fictional records and runs without a separate server.

```sh
.venv/bin/python -m pytest
.venv/bin/python scripts/demo_bad_inputs.py
```

For a production build check, run `cd frontend && npm run build` from the root after the frontend dependencies are installed.

## Pipeline Studio

Stop any existing FastAPI process, then enable Studio with one command from the project root. The input directory can contain the four CSVs directly or contain approved immediate subfolders.

```sh
.venv/bin/python -m scripts.start_studio --input-dir "./coherent-clinical-data-csv"
```

The launcher writes a fresh token to the private, Git-ignored file `outputs/.studio-token`. Open it locally in your editor and copy the token.

Open **Pipeline Studio**, enter the same token, find approved folders, validate headers and choose whether to shift dates. Build and activate a candidate after reviewing its counts. Studio refuses symlink escapes and arbitrary client paths, checks a local client and origin, runs one job at a time and uses isolated temporary directories. Use a single loopback server with a trusted, stable source folder. Activation lasts until the server exits. For durable outputs, run the CLI. Rebuild old schema artifacts before use.

## Research workflow

- Use the clinical catalog to find common concepts by code or reviewed label and add them to the console. Metformin and other reviewed ingredients can also be entered as a generic name when available.
- Choose diagnosis ANY or ALL, medication product or generic name, minimum age at first match, lab code and unit, comparator, window after medication and minimum observations. Day windows start on the next calendar day, with the stated upper day inclusive. Counts are distinct patients.
- Try `How many patients have type 2 diabetes?` or `Count patients with type 2 diabetes who had HbA1c above 6% within 90 days after starting metformin`. Interpret the question locally, review or edit the definition, then explicitly run it. Unsupported terms and clauses require clarification. The console keeps saved definitions in browser session memory.
- Use the receipt button to recompute a query on its producing run and download JSON for reviewed concepts. If activation changed the selected run, execute the query again before exporting. Suppressed counts are omitted from the result. Runtime cohort and progression safeguards leave a cross-query differencing risk.
- For a short demo, validate and build the benchmark with date shifting, activate it, show the official result, run a different manual or interpreted query, export a receipt, demonstrate suppression and finish with Privacy Lab.

[Demo guide](docs/DEMO_GUIDE.md) · [Manual test guide](docs/MANUAL_TEST_GUIDE.md) · [QA results](docs/QA_REPORT.md) · [UI refinement](docs/UI_REFINEMENT.md)
