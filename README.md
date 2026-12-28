# ClinQuery

ClinQuery turns four synthetic clinical exports into a local research database and explains how each rule changes a patient count.
**Synthetic data only. Never use actual patient records.** Judges can reproduce the result, compare thresholds and explore privacy risks with fictional data.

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

### 2. Build and open the local application

Place the separately supplied synthetic folder `coherent-clinical-data-csv` in the repository root for one-click sample selection. You can also begin without a sample.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python -m scripts.start_studio
```

Use the tab opened at **http://127.0.0.1:8080**. The launcher serves both UI and API. No second terminal, prior database or pasted credentials are required. On subsequent starts run only the last command. For another trusted root, append `--input-dir "./data"`. This enables its complete four-file folders one level down too. Set `--port 8081` if necessary. Stop with Ctrl+C. A refresh loses the in-memory administrative session. Relaunch or unlock locally with the private recovery token in ignored `outputs/.studio-token`. Never share it.

**Home → Import Data** → select the sample or four files → confirm synthetic data → **Validate files** → optionally **Protect patient dates** → **Process dataset** → review → **Use processed dataset**. Check **Data Quality**, open **Challenge Benchmark** and select **Run benchmark**. Expect **66** on the supplied data. In **Research Explorer** try “How many patients have type 2 diabetes?” → **Interpret locally** → review **Research criteria** → **Run query**. Use **Edit filters** only to adjust the definition. Open **Privacy & Safety** → **Run Safety Tests**.

[Demo](docs/DEMO_GUIDE.md) · [Manual tests](docs/MANUAL_TEST_GUIDE.md) · [QA](docs/QA_REPORT.md) · [Deployment](docs/DEPLOYMENT_GUIDE.md) · [Clinical intelligence](docs/CLINICAL_INTELLIGENCE.md)

### 3. Optional durable command-line build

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

The short form `.venv/bin/python src/pipeline.py --input-dir "./data"` writes the same default pair. Studio activation is temporary and restores that configured pair on restart. Use `CLINQUERY_DB` and `CLINQUERY_REPORT` for other destinations.

Python’s CSV reader provides explicit field and record validation. SQLite indexes exact duplicate keys in memory. DuckDB stores related tables for reusable SQL cohorts. Pandas would also support transformations. This design prioritizes persistent analytical queries and makes no performance claim against Pandas. FastAPI exposes aggregate results. React handles review and NumPy powers advisory statistical checks. The sample derives from [MITRE’s Coherent Data Set](https://registry.opendata.aws/synthea-coherent-data/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The pipeline cleans, links and pseudonymizes it locally.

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
