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

Executed via `scripts/run_intelligence.py --db outputs/clean.duckdb --out outputs/intelligence_report.json` (`config_version: clinquery-iforest-v2`):

- **Eligible groups analyzed**: 96 `(code, unit)` groups
- **Groups skipped (insufficient sample)**: 23
- **Groups skipped (constant distribution)**: 2
- **Numeric observations analyzed**: 1,363,880
- **Total wall-clock runtime**: 20.19 s
- **ML runtime (Isolation Forest)**: 16.72 s
- **Statistical baseline runtime (IQR + MAD)**: 0.06 s
- **Peak Python allocation (`tracemalloc`)**: 26.31 MiB
- **Process peak RSS (`getrusage`)**: 194.06 MiB
- **Records modified or deleted**: **0** (`advisory_only: true`)

### Selected Key Laboratory Findings (Aggregate Only)

| LOINC | Measurement | Unit | n | IForest flagged | IQR flagged | MAD flagged | Consensus |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `4548-4` | Hemoglobin A1c | `%` | 31,233 | 4.12% (1,287) | 0.03% (10) | **Suppressed** | **Suppressed** |
| `38483-4` | Creatinine | `mg/dL` | 43,569 | 3.34% (1,455) | 2.06% (896) | 1.32% (573) | 2.06% (896) |
| `2571-8` | Triglycerides | `mg/dL` | 34,858 | 2.39% (832) | 1.97% (686) | 1.82% (634) | 1.97% (686) |
| `2085-9` | HDL cholesterol | `mg/dL` | 34,858 | 4.43% (1,543) | 0.16% (56) | **Suppressed** | 0.16% (56) |
| `39156-5` | BMI | `kg/m2` | 46,076 | 7.60% (3,504) | 8.60% (3,961) | 9.69% (4,463) | 7.60% (3,504) |
| `33914-3` | eGFR | `mL/min` | 14,640 | 8.74% (1,280) | **Suppressed** | 0.18% (26) | 0.18% (26) |
| `33914-3` | eGFR | `mL/min/{1.73_m2}` | 17,164 | 8.01% (1,374) | 9.82% (1,686) | 14.58% (2,503) | 6.39% (1,097) |

Notice how `4548-4` MAD (`0` flagged) and consensus (whose complement `iforest_only` is `< 10`) are suppressed to prevent complementary subtraction, and `33914-3` eGFR is kept strictly separated by unit.

## 5. Controlled Synthetic Evaluation (Not Real Clinical Validation)

Because the supplied dataset has no ground-truth anomaly labels, we **do not** report real-world accuracy, precision, recall, or F1 scores. Instead, we evaluated reproducibility and detection behavior across seven controlled synthetic fixtures with known injected labels:

| Synthetic Fixture | IF(0.60) P / R / F1 | IQR(1.5×) P / R / F1 | MAD(3.5) P / R / F1 | Notes |
| --- | --- | --- | --- | --- |
| 1. Extreme outliers (500 + 25) | 0.658 / 1.000 / 0.794 | 0.893 / 1.000 / 0.943 | 1.000 / 1.000 / 1.000 | IQR & MAD outperform IF on unimodal extremes |
| 2. Moderate anomalies (500 + 25) | 0.610 / 1.000 / 0.758 | 0.926 / 1.000 / 0.962 | 1.000 / 0.520 / 0.684 | IQR highest F1; IF highest recall |
| 3. Skewed lognormal (500 + 20) | 0.606 / 1.000 / 0.755 | 0.690 / 1.000 / 0.816 | 0.800 / 1.000 / 0.889 | MAD best on skewed unimodal data |
| 4. Multimodal clusters (250+250 + 20 gap) | 0.444 / 1.000 / 0.615 | 0.000 / 0.000 / 0.000 | 0.000 / 0.000 / 0.000 | **IQR & MAD fail completely**; IF detects all 20 |
| 5. Repeated discrete ties (500 + 20) | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | n/a (zero spread) | MAD inapplicable when >50% values tie |
| 6. Constant distribution (100) | `skipped_constant` | `skipped_constant` | `skipped_constant` | Safely skipped |
| 7a. Low proportion 1% (990 + 10) | 0.217 / 1.000 / 0.357 | 0.833 / 1.000 / 0.909 | 1.000 / 1.000 / 1.000 | Fixed IF threshold flags more normal tails |
| 7b. High proportion 15% (425 + 75) | 0.767 / 0.613 / 0.681 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | Subsample masking lowers IF recall at 15% |

## 6. Privacy Protections & Clinical Limitations

- **Aggregate-only output**: zero patient IDs, zero individual anomaly scores, zero raw observation rows.
- **Distinct-patient & cell suppression**: every subgroup (`iforest_flagged`, `iqr_flagged`, `mad_flagged`, `consensus`, `iforest_only`, `stat_only`) and every histogram bin checks **both** observation count (`>= 10`) and distinct patient count (`>= 10`), plus complementary counts (`>= 10`).
- **Secondary suppression**: if a single histogram bin is suppressed, the smallest non-empty published bin is also suppressed so `numeric_count - sum(other_bins)` cannot reconstruct it. If `consensus` and `iforest_only` differ in suppression while `iforest_flagged` is released, both are suppressed.
- **Cache staleness invalidation**: cached reports are keyed by `dataset_run_id:config_version` and discarded whenever the active dataset changes.
- **Clinical limitation**: a statistically unusual value is **not** necessarily incorrect. High HbA1c values reflect poorly controlled diabetes, not data corruption. No records are ever modified or dropped based on anomaly scores.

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

## Using the final interface

Open Data Quality and choose **Analyze measurements** after activation. Choose **Inspect measurement group** to compare compatible units. Expand **Compare machine learning and statistical methods** for details. Hatched bins can include complementary suppression. Results describe unusual distributions in synthetic data and cannot diagnose illness or certify errors. The interface checks the active version. Hosted demos require a prepared matching report. Research Explorer uses offline interpretation by default and shows when external AI is unavailable.
