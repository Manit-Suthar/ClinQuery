# AGENTS.md — ClinQuery (Dumroo Hackathon 2026: Problem 3)

## Mission
Build a reproducible, privacy-preserving clinical data pipeline and aggregate query API for Problem 3 (Mini Clinical Data Platform).
Research question:
"How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?"

## Confirmed Official Rules
- Diabetes: SNOMED code `44054006` (diagnosis from any date qualifies).
- First metformin date: earliest `START` date of any metformin row.
- HbA1c: LOINC code `4548-4`, measured in `%`, strictly `> 5.7%`, on a **strictly later calendar day** than the first metformin date.
- Calendar dates: use dates **as written in source files** (no timezone shifts).
- Count **unique patients**, not prescriptions or observations.
- Pipeline must accept any input folder with the same 4-CSV layout (`--input-dir`). No hardcoded patient IDs or answers.
- Never silently drop rows: log every rejected/removed row with a safe reference (`source_file`, `row_number`, `reason`) and **zero PII**.
- Query API must return aggregate counts only and **refuse any count < 10**.

## Strict Privacy & Git Safety Rules
- NEVER commit or push raw CSVs, `.duckdb`/`.db` files, `.env`, secrets, logs, or the problem PDF.
- NEVER use `git add .` blindly. Always inspect `git status` and `git diff --staged` before committing.
- NEVER log raw patient IDs, names, addresses, or raw CSV lines in rejection ledgers, error messages, API responses, or tests.
- Use conventional commits (`chore:`, `feat:`, `fix:`, `test:`, `docs:`). Never force-push or rewrite history.

## Workflow
1. Read `docs/PROJECT_STATUS.md` before starting any task.
2. Follow `docs/IMPLEMENTATION_PLAN.md` and `docs/CLEANING_RULES.md`.
3. Run `pytest` before every commit.
4. Update `docs/PROJECT_STATUS.md` and `docs/AI_LOG.md` after each milestone.
