# Cleaning rules

The unshifted and shifted runs used the same four input files. Counts below are rows.

| Source | Read | Accepted | Rejected |
| --- | ---: | ---: | ---: |
| patients.csv | 3,539 | 3,539 | 0 |
| conditions.csv | 35,874 | 35,874 | 0 |
| medications.csv | 371,210 | 371,210 | 0 |
| observations.csv | 1,480,409 | 1,479,160 | 1,249 |

- A file must contain its required headers without repeated names. Invalid headers or unreadable CSV syntax fail the run. A record with the wrong number of fields goes to the rejection ledger.
- Within each file, compare every parsed field before normalization. Process the first occurrence and reject subsequent exact matches. All 1,249 rejections were duplicate observations.
- Reject blank patient identifiers, references to unknown patients and conflicting records for an already accepted patient identifier. Load patients first.
- Parse dates as written and discard time and offset. Reject impossible dates and empty required dates. Retain blank STOP and DEATHDATE as SQL NULL. Across accepted records, 1,850,370 rows had a timestamp normalized and 35,826 had an optional date retained as NULL.
- Map RxNorm 860975 or a description containing the whole word “metformin”, case-insensitively, to the generic name metformin. This mapped 28,065 rows. Other drugs remain searchable by code. The benchmark has 161 distinct medication codes. Metformin covers one code and 28,065 of 371,210 prescriptions (7.56%). Broader coverage needs a versioned RxNorm ingredient map, including combination and retired codes.
- Require finite decimal values and percent units for HbA1c code 4548-4. Trim unit whitespace before comparison. All 31,233 accepted HbA1c rows passed. Compare with 5.7 before converting to floating point for the official question.
- For other observations, retain numeric value strings regardless of TYPE, along with their original units. Replace nonnumeric or nonfinite values with NULL while retaining the observation. This cleared 108,308 nonempty values. Numeric queries require a lab code. The HbA1c percent filter with strict threshold 5.7 shares the official exact-decimal predicate. Other numeric comparisons now use Decimal against the stored value string. A mixed-unit code requires an explicit lab_unit. A single unit is selected automatically.
- Normalization counts measure accepted rows touched by each rule. One row may contribute to several rules. Rejected rows each receive their first applicable reason. The private ledger uses CSV record numbers counting the header as record 1.
- Calculate age on the source drug start date, before optional shifting. A February 29 birthday reaches its anniversary on February 28 in a non-leap year. The supplied patients file had zero February 29 births.
- Count each diagnosed patient once. Use the earliest metformin start, require age at least 18 that day, and require at least one qualifying HbA1c on a later calendar day. A diagnosis on any date qualifies.

## Source count reconciliation

- Matching the rejection record numbers to the source showed that one of the 1,249 duplicate observations was an HbA1c. The 31,234 source HbA1c observations therefore yielded 31,233 accepted measurements.
- All 108,308 entries in `free_text_values_removed` were nonempty, nonnumeric values from accepted non-HbA1c observations marked as text. Zero came from other types or nonfinite numeric values. These observations remain available for presence queries.
- The 35,826 rows in `blank_optional_date_rows` comprise 2,000 blank patient death dates, 22,007 blank condition stop dates and 11,819 blank medication stop dates.

## Final audit

- Diagnosis, medication and observation codes must fit the supported coding shapes. Observation codes also accept the benchmark’s three named health metrics. Exact source patient ID matches in code or unit fields are rejected. Units are trimmed and validated against the reviewed labels in `src/metadata.py`. Unrecognized units and ill-shaped codes are rejected with safe reason labels. Add new units to that vocabulary only after review. The supplied benchmark had zero additional rejections.
- Five of 155 accepted observation codes have multiple units, across 88,339 rows. Three use both U/L and [iU]/L, one uses g/L and g/dL, and one uses both absolute mL/min and body-surface-area-indexed mL/min/{1.73_m2}. The two clearance measures describe different quantities. Keep unit groups separate until each conversion is verified against the test definition and source convention. This is partial coverage of the brief’s one-unit requirement.
- Use a JSON string for a high-precision threshold to preserve the number end to end. Official strict HbA1c qualification uses the precomputed decimal predicate for both API routes.

## Versioned normalization

The bundled public RxNorm snapshot (07-Dec-2026) verified ingredients for 153 of 161 benchmark product codes using NLM concept properties and direct or indirect IN relationships. Product names retain public strength, form and brand annotations when supplied by RxNorm. The product code stays separate from its normalized ingredients. Coverage was 370,841 mapped rows, including 51,302 combination rows, with 369 unmapped rows. Unmapped codes remain searchable by product code. [NLM RxNorm relationships](https://lhncbc.nlm.nih.gov/RxNav/APIs/api-RxNorm.getRelatedByType.html)

Ten globulin measurements (10834-0) were converted from g/dL to g/L by multiplying by ten using exact decimal arithmetic. Four mixed-unit codes remain. The three enzyme codes retain U/L and [iU]/L separately pending source validation. The clearance code retains indexed and absolute measures separately. There were no unit aliases merged or new rejections on the benchmark. [LOINC globulin units](https://r-details.loinc.org/Community/10834-0.html)

## Historical medication review

The current registry supersedes the earlier 153-product snapshot. The eight missing products were obsolete in RxNorm. We used the historical ingredient and strength records, taking distinct lowercased base names and excluding the inactive pack component “inert ingredients”. No source descriptions were published. Each link below points to the NLM record used.

| Historical product | Generic ingredients |
| --- | --- |
| [105078](https://rxnav.nlm.nih.gov/REST/rxcui/105078/historystatus.json) | penicillin G |
| [1366343](https://rxnav.nlm.nih.gov/REST/rxcui/1366343/historystatus.json) | levonorgestrel |
| [1665227](https://rxnav.nlm.nih.gov/REST/rxcui/1665227/historystatus.json) | ciprofloxacin |
| [1723208](https://rxnav.nlm.nih.gov/REST/rxcui/1723208/historystatus.json) | alfentanil |
| [198767](https://rxnav.nlm.nih.gov/REST/rxcui/198767/historystatus.json) | pancreatin |
| [749762](https://rxnav.nlm.nih.gov/REST/rxcui/749762/historystatus.json) | ethinyl estradiol and levonorgestrel |
| [749882](https://rxnav.nlm.nih.gov/REST/rxcui/749882/historystatus.json) | mestranol and norethindrone |
| [757594](https://rxnav.nlm.nih.gov/REST/rxcui/757594/historystatus.json) | norethindrone |

The refreshed sample mapped all 161 products and 371,210 rows, including 51,452 combination prescriptions. Unreviewed codes in another export can still remain unmapped. Rebuild older artifacts to apply this snapshot. The new run still separates U/L and [iU]/L for 1742-6, 1920-8 and 6768-6 pending source confirmation. For 33914-3, absolute and indexed clearance require different interpretation. No additional conversions were inferred.
