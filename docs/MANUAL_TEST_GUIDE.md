# ClinQuery manual test guide

Use only the supplied synthetic sample or approved fictional fixtures. Follow [local setup](../README.md) and use the tab opened by the launcher. Keep private files, tokens and terminal windows out of recordings.

## Home and Import Data

1. With no matched pair, Home shows **Required files**. With a pair, expect **Processed dataset active**, **Continue researching**, **View dataset summary** and **Import another dataset**. Service readiness does not imply data availability.
2. Choose **Explore the supplied sample dataset** if available. Otherwise use **Import Data**. The sample requires the supplied folder in the project root. A different approved root appears as a numbered **Approved folder**. No folder names or server paths are displayed.
3. To test uploads, choose **Select four CSV files** and select all four at once under **Choose CSV files**. Try three first, an unexpected filename, then a missing column in a fictional copy. Expect a missing status, a filename error or a named header requirement. Do not edit the supplied files.
4. Select **Supplied sample dataset**, check **I confirm these records are synthetic.** and choose **Validate files**. Expect four verified headers. Leave **Protect patient dates** unchecked, choose **Process dataset** and watch actual stage and row counts. Review accepted and rejected records and choose **Use processed dataset**. The active page switches to Data Quality. A malformed CSV must leave the prior dataset usable.
5. Repeat with **Protect patient dates** checked. On Challenge Benchmark, run again to compare the two results for identical files processed in this session. Changing the setting requires another build. Restarting the launcher restores the configured disk pair. After refreshing, use **Unlock imports** with the current local recovery token or restart the launcher.

## Data Quality and Challenge Benchmark

- Check 3,539 patients, 1,891,032 source rows, 1,889,783 accepted and 1,249 duplicate observations rejected. **Explore record flow** lets you inspect each source. Check the **Data cleaning report** for 371,210 prescriptions mapped, zero unmapped, 10 lab conversions and 108,308 text values cleared.
- Under **Unusual measurement analysis** choose **Analyze measurements** if uncached. Expect 96 groups, 1,363,880 measurements and zero modifications. Change **Inspect measurement group**, compare units, expand **Compare machine learning and statistical methods** and **How Isolation Forest works (fictional example)**. A new activation requires a matching analysis.
- Open **Challenge Benchmark** and click **Run benchmark**. Expect 66 distinct patients on the sample. Select **Explain calculation**, **View research definition**, then **Next** through the stages. Expect 3,539 → 382 → 215 → 215 → 66. Select **Export research receipt** and inspect the downloaded version and criteria. Counts below ten and small stage differences can hide results on other datasets.

## Research Explorer

Choose **Ask a question**. Type one example, click **Interpret locally**, read the plain-language interpretation, check **Research criteria**, then click **Run query** on the same screen. **Edit filters** opens the manual builder. **Technical details** shows the codes. **Download receipt** exports the reviewed study. Changing the input clears the last answer. Click **More examples** for additional questions. Offline review requires no credentials.

| Example or example button | Expected on supplied data |
| --- | --- |
| How many patients have type 2 diabetes? | 382 |
| How many patients have prediabetes? | 1,516 recorded diagnoses |
| How many patients have type prediabetes? | Suggested correction, then 1,516 after confirmation |
| How many patients take metformin? | Confirmation of prescription history, then 215 |
| How many patients were prescribed metformin? | 215 |
| How many patients started metformin after age 40? | 99, meaning completed age at least 41 |
| How many patients had HbA1c above 6%? | 1,356 |
| Official benchmark cohort | 66 |
| Inclusive threshold comparison | 68 |
| 90-day post-initiation follow-up | Hidden for privacy |
| Repeated elevated HbA1c | 64 |
| Prediabetes or type 2 diabetes | 1,667 |
| How many patients feel better? | Clarification, no execution |

Choose **Build a question manually** → **Clear filters** → **Search the clinical catalog**. Enter HbA1c in **Code or clinical term**, click **Search catalog** and choose **Hemoglobin A1c**. Choose **Operator** > and **Lab value** 6. Under **Advanced filters** set **Minimum observations** to 2. **Run query** and **Recompute and download receipt** should both show 1,308. Use **Run example studies** → **Privacy Block (< 10)** to see a hidden result. To test a stale receipt, activate a different dataset in another authorized tab before exporting. Expect a request to rerun.

## Privacy & Safety and recovery

Click **Run Safety Tests**. Expect four invalid rows rejected, the rare diagnosis count hidden and no fictional identifiers detected. Click **Step 3: Subtract A − B** to see how two allowed results reveal one person. Compare **Bucketed counts** and **Overlap restriction**. These controls affect the simulation only.

Tab through controls to check visible focus and use Enter to activate a button. At mobile width confirm the navigation wraps and tables scroll within their sections. Simulate network loss, try the safety button, restore connectivity and choose **Reconnect**. If unavailable, restart the launcher and use its new tab.
