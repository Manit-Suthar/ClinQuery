# AI log

Implemented the Phase 1 CLI and fictional-data tests using AGENTS.md and the supplied Phase 1 specification. The referenced implementation plan, cleaning rules and prior status document were absent. Executed pytest and the CLI against the supplied dataset, with local artifacts in ignored outputs/.

Phase 1 decision history supplied by the project owner includes replacing a DuckDB LEFT ANTI JOIN attempt with NOT EXISTS for orphan checking, deferring a separate React setup in favor of backend-first work and leaving the UI choice open. The current pipeline checks orphan references with Python dictionary membership. DuckDB stores and queries the clean clinical data. Python parses CSV records and SQLite tracks exact duplicates in memory. The pipeline does not use Pandas or Polars.

Phase 2 added accepted-row normalization counts, retained numeric labs independently of TYPE and stored age at medication start before shifting. An aggregate check of the unshifted patient table found zero February 29 birthdays, so the February 28 anniversary convention affected zero supplied patients.

Added and exercised five local API endpoints, a temporary fictional-data demo, response suppression and privacy tests. Rebuilt both real artifact pairs locally. The official query returned 66 in each mode. The demo rejected four faulty records and suppressed its small-cohort query.
