# Short demonstration

Follow [setup](../README.md). Start the launcher from the project root with the synthetic sample folder present. Use the opened tab. Close private files, browser developer tools and notifications before recording.

1. **Home** — “ClinQuery helps researchers count patients without exposing individual histories.” Choose **Explore the supplied sample dataset**.
2. **Import Data** — Confirm synthetic data. Choose **Validate files**, explain **Protect patient dates**, then **Process dataset**. Explain why a failed replacement leaves the current dataset intact. Review the counts and click **Use processed dataset**.
3. **Data Quality** — Show 1,249 duplicate observations and the cleaning report. Select **Clinical Data Quality Intelligence** and click **Analyze measurements**. Explain that a valid number may still be unusual. Change **Inspect measurement group** and point out that zero records changed.
4. **Challenge Benchmark** — Read the question and click **Run benchmark**. Walk through the stages ending at **66**. Explain first prescription, exact age, strict threshold and later day. Click **Export research receipt**.
5. **Research Explorer** — Click **Type 2 diabetes**, choose **Interpret locally** and read **Research criteria**. Click **Run query** to show 382 and **Download receipt** to save the result. Enter “How many patients have type prediabetes?” and interpret again. Confirm the recorded diagnosis by clicking **Run query** to show 1,516. Choose **Edit filters** → **Run example studies** → **Privacy Block (< 10)**.
6. **Privacy & Safety** — Click **Run Safety Tests**. Show the four rejected inputs and one hidden result. Select **Step 3: Subtract A − B**. Explain that 12 minus 11 reveals one person and the live threshold cannot stop all such comparisons.

For a longer demonstration, process the identical sample with the opposite date option. Activate and run the benchmark to show the computed comparison. Rehearse with the [manual guide](MANUAL_TEST_GUIDE.md). Submit the recording, code link and [one-page report](../ONE_PAGE_REPORT.md) through the organizer’s channel. Keep all datasets and private artifacts out of the submission.
