# Architecture

```text
Four local CSVs → pipeline normalization → HMAC and optional shifting → DuckDB + JSON report
                   ↑ Studio candidate worker                          ↓ verified activation
Offline grammar → validated research definition → aggregate engine → React console and receipt
                          ↑ public, thresholded clinical catalog
```

The CLI and Studio call the same pipeline function. SQLite tracks exact duplicates in memory. DuckDB stores the accepted rows and executes parameterized aggregate queries. A shared run ID ties each database to its report. The Studio worker validates headers, writes isolated artifacts, verifies the metadata after the build and activates both paths together. Jobs and activation are process-local.

The pipeline reads a pinned public RxNorm registry, and its lab normalization rules are specific to individual codes. The research engine anchors timing and age to the earliest matching prescription. Date shifts move every date for a patient together, including the derived adult anniversary.

The offline interpreter handles only complete supported phrases. Its output is validated using the same model as manually constructed queries. The UI asks the researcher to review the definition. The query engine owns the count and publication decision. Future interpreters can produce the same validated structure without receiving private artifacts.
