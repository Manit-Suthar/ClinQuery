# ClinQuery manual test guide

Use synthetic data only. Start with the commands in the [demo guide](DEMO_GUIDE.md). Keep the Studio token local. The dashboard opens at http://localhost:5173.

| Screen | Control and example | Expected behavior | If it fails |
| --- | --- | --- | --- |
| Overview | Read API status and date-shift state | Connected and a date-shift value appear with a valid database/report pair | Start the API. Rebuild paired artifacts if the API says the run does not match. |
| Overview | Select Observations in the pipeline | The flow highlights that source and reports its input, acceptance and rejection counts | Select the label with Tab and Enter if hover is unavailable. |
| Overview | Read Normalization ledger | CLI-derived metrics distinguish mapped, combination and unmapped medications | Four mixed-unit lab codes remain separate. A mapping gap can be legitimate. |
| Research Cohort | Next and Prev | Walk diagnosis, matched medication, age and HbA1c stages | A small cohort or a small change may withhold stages. |
| Pipeline Studio | Paste the local token and select Find approved folders | Lists only approved folders with the required files | Use the token from the current launcher invocation and confirm the configured root. |
| Pipeline Studio | Approved folder, Validate headers | The four required headers pass | Match the names and required fields in the README. A missing file or symlink is excluded. |
| Pipeline Studio | Shift dates per patient, Build candidate | The stage ledger highlights actual work and counts processed rows | Wait for Validated candidate. A failed build preserves the active dataset. |
| Pipeline Studio | Review normalization and rejections, then Activate dataset | The candidate becomes active. The supplied dataset gives 66 with shifting on or off | Reconnect after switching servers. Activation lasts for the API session. |

## Query Console

Click **Official Cohort** for a complete example. Use **Clear filters** before a diagnosis-only or lab-only study. The right panel renders the current definition in plain language. Click **Run query** to execute edited filters. **Logical query preview** shows the planned payload, and **Inspect API Request & Response** shows the request and response after a run.

| Control | Example | Meaning and validation |
| --- | --- | --- |
| Diagnosis code | 44054006 | Type 2 diabetes recorded at any date. Leave blank for any diagnosis. |
| Drug generic name | metformin | Find prescriptions matching this ingredient or the selected product name. |
| Lab code and Lab unit | 4548-4 and % | Select a test. A mixed-unit test requires a unit choice. |
| Operator and Lab value | > and 5.7 | Strictly above 5.7. Provide both fields for a numeric filter. |
| Minimum age at drug | 18 | Inclusive age at the earliest eligible prescription. Use a nonnegative integer. |
| Lab must be after first drug date | On | Requires a selected medication and a later calendar day. Off permits any date. |
| Diagnosis codes (advanced) | 44054006,15777000 | Enter distinct comma-separated codes. This replaces the single diagnosis selection. |
| Diagnosis matching | ANY or ALL | ANY requires at least one diagnosis. ALL requires each code. |
| Drug product code | 860975 | Select an exact RxNorm product instead of an ingredient. |
| Maximum days after first drug | 90 | Inclusive upper bound with later-day timing on. Range is 1–36,500. |
| Minimum observations | 2 | At least two qualifying cleaned observation rows. Range is 1–1,000. |
| Saved session definitions | Save current definition, then Load definition 1 | Reuse the filters while the app session stays open. |
| Show cohort progression | Use after a released result | Small stages or differences are withheld. Separate queries can still disclose differences. |
| Recompute and download receipt | Try the Official Cohort and Privacy Block | The JSON includes the definition, run and versions. A suppressed count is null. If the active run changed, run the study again. |

The benchmark presets return 66, 68 and 70 for Official Cohort, Boundary and Timing. High Cutoff and Privacy Block display suppression. A diagnosis-only study for 44054006 returns 382.

### Offline question library

Expand **Interpret a research question**, enter a complete prompt, and click **Interpret locally**. Review the definition and choose **Use this definition**, then **Run query**. You can edit any supported criterion before running it.

| Example | Expected interpretation |
| --- | --- |
| How many patients have type 2 diabetes? | Diagnosis 44054006 |
| Count patients aged 18 or older when they started metformin, with type 2 diabetes, who had HbA1c above 5.7% after their first metformin date. | Full benchmark definition |
| How many patients started metformin at age 40 or older? | Metformin, minimum age 40 |
| Count patients with HbA1c greater than 6%. | HbA1c > 6% |
| Count patients who had HbA1c above 6% within 90 days after starting metformin. | Metformin, strictly later day through day 90 |
| Count patients with at least two HbA1c observations above 5.7% after starting metformin. | Minimum observations 2 |
| Find patients with HbA1c of at least 5.7%. | Inclusive threshold |
| Find patients with high sugar. | Clarification, no query |
| Predict which patients will develop cancer next year. | Unsupported, no query |

Contradictions, record requests, SQL, and instructions to bypass privacy return no executable definition. An empty question triggers input validation.

### Catalog and Privacy Lab

- Open **Search the clinical catalog**. Search `diabetes`, `44054006`, `metformin`, `HbA1c`, or `4548-4`. Use **Catalog category** to filter by diagnoses, medications or laboratory tests. Click a term to fill its field. An unknown term returns an empty state. Rare concepts and rare units stay off the catalog.
- In **Privacy Lab**, read the fictional before/after transform, then run **Run Verification Suite**. It checks units, dates, orphan references, invalid measurements and small-cohort suppression on synthetic data.
- Under **Minimum count only**, select **Step 3: Subtract A − B**. The fictional counts 12 and 11 differ by one. **Bucketed counts** illustrates rounding each to 10. **Overlap restriction** illustrates withholding the second answer. These are experimental examples.

See the [QA report](QA_REPORT.md) for recorded outcomes and the [browser suite](../scripts/acceptance.mjs) for repeatable checks.

## Data quality intelligence & optional AI checks

1. **Overview → Data quality intelligence**:
   - Click **Run anomaly analysis** if `status === "not_run"` (or verify `96` groups, `1,363,880` observations, `Advisory only · 0 records modified`).
   - Select `Hemoglobin A1c (4548-4, %)` — verify histogram renders with Tukey IQR fence and `MAD` / `Consensus` show `Suppressed` (`< 10`).
   - Switch to `eGFR (33914-3, mL/min)` and `eGFR (33914-3, mL/min/{1.73_m2})` — verify separate units and distinct distributions.
   - Expand **How Isolation Forest works (fictional example)** — verify fictional points render cleanly.
2. **Query Console → Interpret a research question**:
   - Click **Official benchmark cohort**, keep `Offline deterministic`, click **Interpret locally**, click **Use this definition**, and click **Run query** → verify **66**.
   - Switch to **External AI (optional)**, verify the boundary notice and opt-in checkbox appear, check the box, click **Interpret with external AI** → verify honest `credentials_missing` status when no `GEMINI_API_KEY` is set (or live JSON review when configured).
