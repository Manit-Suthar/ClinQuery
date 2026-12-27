# AI log

Implemented the Phase 1 CLI and fictional-data tests using AGENTS.md and the supplied Phase 1 specification. The referenced implementation plan, cleaning rules and prior status document were absent. Executed pytest and the CLI against the supplied dataset, with local artifacts in ignored outputs/.

Phase 1 decision history supplied by the project owner includes replacing a DuckDB LEFT ANTI JOIN attempt with NOT EXISTS for orphan checking, deferring a separate React setup in favor of backend-first work and leaving the UI choice open. The current pipeline checks orphan references with Python dictionary membership. DuckDB stores and queries the clean clinical data. Python parses CSV records and SQLite tracks exact duplicates in memory. The pipeline does not use Pandas or Polars.

Phase 2 added accepted-row normalization counts, retained numeric labs independently of TYPE and stored age at medication start before shifting. An aggregate check of the unshifted patient table found zero February 29 birthdays, so the February 28 anniversary convention affected zero supplied patients.

Added and exercised five local API endpoints, a temporary fictional-data demo, response suppression and privacy tests. Rebuilt both real artifact pairs locally. The official query returned 66 in each mode. The demo rejected four faulty records and suppressed its small-cohort query.

Phase 3 added mixed-unit refusal and unit discovery, then built the React dashboard after the backend contract was in place. The bad-input endpoint runs the synthetic CLI in an isolated subprocess so its temporary database settings cannot redirect other API requests. The differencing example uses fictional ages. Read-only reconciliation verified the HbA1c duplicate and the optional-date and text counts documented in CLEANING_RULES.md. Frontend installation and build used a temporary copy to keep generated dependencies and build artifacts outside the repository.

Redesigned the React frontend after reviewing the FastAPI response fields. Replaced Recharts and the card layout with Swiss clinical typography, animated SVG streams, proportional cohort strips, a query console and an interactive privacy lab. Fontsource supplies local copies of the Google Fonts for offline presentations. Chrome testing of consecutive queries exposed an animation updating an unmounted result. Moved the count animation to Framer Motion values. Backend code, tests and data stayed outside this change.

Restored purposeful Lucide monoline icons and added public clinical reference guides, an interactive HbA1c ruler and a session comparison log. Kept the privacy preset at minimum age 150 and verified suppression in Chrome. The public reference bands and the query operator are displayed separately. A frontend-only ignore exception makes the reference module visible to Git while other files under src/data remain ignored.
