# Clinical Data Quality Intelligence & Optional AI Interpretation

## 1. Problem Addressed

Deterministic cleaning rules catch exact duplicates, impossible calendar dates, missing references, and unit mismatches. They do **not** surface statistically unusual numeric observations that pass syntactic validation—such as extreme creatinine spikes, right-skewed triglycerides, or rare low HDL values.

ClinQuery adds two complementary, privacy-preserving intelligence capabilities:

1. **Clinical Data Quality Intelligence (`src/intelligence.py`)** — Unsupervised anomaly detection (Isolation Forest) compared against Tukey IQR and Modified Z-score (MAD) baselines across compatible `(code, canonical_unit)` laboratory groups.
2. **Optional AI-Assisted Research Interpretation (`src/ai_interpret.py`)** — A provider-abstracted optional Gemini REST interpreter paired with strict local PII screening, explicit user opt-in, and Pydantic schema validation. The deterministic offline parser (`src/interpret.py`) remains the default and always works with zero external calls.

## 2. Dataset Suitability & Feature Preparation

Each observation group is keyed strictly by `(code, canonical_unit)`.

- **Never mixed**: unrelated lab tests and incompatible units (for example, eGFR `mL/min` vs `mL/min/{1.73_m2}`, or enzymes `U/L` vs `[iU]/L`) are analyzed separately.
- **No non-measurement features**: patient IDs, names, dates, and clinical code integers are never fed into the model.
- **Eligibility thresholds**: groups require at least `30` finite numeric observations and `10` distinct patients.
- **Safe handling**: `NaN`, `Inf`, `-Inf`, missing values, and non-numeric strings are excluded and counted. Constant distributions (`min == max`) are explicitly skipped as `skipped_constant`.

## 3. Selected Algorithms & Why

| Method | Type | Rationale |
| --- | --- | --- |
| **Isolation Forest** (`Liu, Ting & Zhou 2008`) | Unsupervised ML | Implemented in pure NumPy with deterministic seeding (`seed=42`, `n_trees=64`, `max_samples=256`, `score_threshold=0.60`). Makes no Gaussian assumption, isolates extreme values in fewer random splits than dense interior points, and avoids heavyweight ML dependencies. |
| **Tukey IQR Fence** (`1.5 × IQR`) | Statistical baseline | Simple, distribution-free, interpretable quartiles. Automatically marked `n/a` if `IQR == 0`. |
| **Modified Z-score (MAD)** (`|M| > 3.5`) | Statistical baseline | Uses median and median absolute deviation (`0.6745 × (x - median) / MAD`), resisting extreme outliers that distort standard deviation. Automatically marked `n/a` if `MAD == 0`. |

### Mathematical Intuition (Isolation Forest)

Given a random subsample of size $\psi$ (up to 256), each isolation tree recursively selects a random split value between the node's minimum and maximum. An observation's path length $h(x)$ is the number of splits required to isolate it. Averaged over $T$ trees and normalized by the expected BST unsuccessful-search path length $c(\psi) = 2H(\psi - 1) - 2(\psi - 1)/\psi$:

$$s(x, \psi) = 2^{-E[h(x)] / c(\psi)}$$

Values near 1 isolate quickly (unusual); values near 0.5 lie inside dense typical clusters.

## 4. Measured Performance on Supplied Benchmark

Executed via `scripts/run_intelligence.py --db outputs/clean.duckdb --out outputs/intelligence_report.json`:

- **Eligible groups analyzed**: 96 `(code, unit)` groups
- **Groups skipped (insufficient sample)**: 23
- **Groups skipped (constant distribution)**: 2
- **Numeric observations analyzed**: 1,363,880
- **Total wall-clock runtime**: 19.83 s
- **ML runtime (Isolation Forest)**: 17.84 s
- **Statistical baseline runtime (IQR + MAD)**: 0.07 s
- **Peak Python memory (`tracemalloc`)**: 11.92 MiB
- **Records modified or deleted**: **0** (`advisory_only: true`)

### Selected Key Laboratory Findings (Aggregate Only)

| LOINC | Measurement | Unit | n | IForest flagged | IQR flagged | MAD flagged | Consensus |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `4548-4` | Hemoglobin A1c | `%` | 31,233 | 4.12% (1,287) | 0.03% (10) | 0.00% (0) | 0.03% (10) |
| `38483-4` | Creatinine | `mg/dL` | 43,569 | 3.34% (1,455) | 2.06% (896) | 1.32% (573) | 2.06% (896) |
| `2571-8` | Triglycerides | `mg/dL` | 34,858 | 2.39% (832) | 1.97% (686) | 1.82% (634) | 1.97% (686) |
| `2085-9` | HDL cholesterol | `mg/dL` | 34,858 | 4.43% (1,543) | 0.16% (56) | **Suppressed** | 0.16% (56) |
| `39156-5` | BMI | `kg/m2` | 46,076 | 7.60% (3,504) | 8.60% (3,961) | 9.69% (4,463) | 7.60% (3,504) |
| `33914-3` | eGFR | `mL/min` | 14,640 | 8.74% (1,280) | 0.00% (0) | 0.18% (26) | 0.18% (26) |
| `33914-3` | eGFR | `mL/min/{1.73_m2}` | 17,164 | 8.01% (1,374) | 9.82% (1,686) | 14.58% (2,503) | 6.39% (1,097) |

Notice how `2085-9` MAD flagged `< 10` observations and was **automatically suppressed** by the privacy safeguard, and `33914-3` eGFR was kept strictly separated by unit.

## 5. Controlled Synthetic Evaluation (Not Real Clinical Validation)

Because the supplied dataset has no ground-truth anomaly labels, we **do not** report real-world accuracy, precision, recall, or F1 scores. Instead, we evaluated reproducibility and detection behavior on a synthetic fixture containing 500 inliers ($\mathcal{N}(5.5, 0.25)$) and 25 deliberately injected anomalies (10 low in `[0.5, 2.0]`, 15 high in `[10.0, 14.0]`):

| Method / Threshold | True Positives (of 25) | False Positives (of 500) | False Negatives |
| --- | --- | --- | --- |
| Isolation Forest (`0.55`) | 25 | 17 | 0 |
| Isolation Forest (`0.60`, default) | 25 | 8 | 0 |
| Isolation Forest (`0.65`) | 25 | 2 | 0 |
| Isolation Forest (`0.70`) | 25 | 0 | 0 |
| Tukey IQR (`1.5×`) | 25 | 3 | 0 |
| Modified Z-score (`\|M\| > 3.5`) | 25 | 0 | 0 |

## 6. Privacy Protections & Clinical Limitations

- **Aggregate-only output**: zero patient IDs, zero individual anomaly scores, zero raw observation rows.
- **Cell suppression**: nonzero counts `< 10` (and complements revealing `< 10`) are suppressed (`count: null`, `pct: null`). Histogram bins with `1–9` observations are hatched and suppressed.
- **Cache staleness invalidation**: cached reports are keyed by `dataset_run_id:config_version` and discarded whenever the active dataset changes.
- **Clinical limitation**: a statistically unusual value is **not** necessarily incorrect. High HbA1c values (for example `9.6%`) reflect poorly controlled diabetes, not data corruption. No records are ever modified or dropped based on anomaly scores.

## 7. Optional AI Research Interpretation Boundaries

- **Two modes**:
  1. `offline` (default): deterministic rule-based parser in `src/interpret.py`.
  2. `ai` (optional): Gemini REST API provider (`GeminiInterpretationProvider` in `src/ai_interpret.py`) via `httpx`. Requires `GEMINI_API_KEY` or `GOOGLE_API_KEY` in the environment.
- **Live verification status**: no external API key was present in the local environment, so external AI was verified with **controlled mocked providers**; live Gemini API verification remains blocked until credentials are supplied.
- **Local screening before transmission**: rejects emails, UUIDs, long numeric IDs (`>= 8` digits), SSN/phone patterns, SQL injection/chaining, individual-record requests, and prompt injection patterns.
- **Strict untrusted output validation**: enforces an explicit allowlist of clinical concepts (`44054006`, `15777000`, `metformin`, `4548-4` in `%`) and FastAPI's `Filters` Pydantic schema (`extra="forbid"`).
- **Zero autonomous execution**: both modes return `requires_review: true` and `auto_executed: false`. FastAPI remains the sole query execution engine.

## 8. Reproduce

```sh
# Run aggregate anomaly analysis on the local DuckDB build
.venv/bin/python scripts/run_intelligence.py --db outputs/clean.duckdb --out outputs/intelligence_report.json

# Run all automated tests (including ML & AI suites)
.venv/bin/python -m pytest -q
```
