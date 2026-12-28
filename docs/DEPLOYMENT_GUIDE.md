# Deployment guide

**Preparation only.** No cloud service was created. Get owner approval and confirm distribution rights before provisioning anything. Use approved synthetic data only. Keep raw inputs, private reports, databases, keys and browser screenshots outside Git and frontend builds.

```text
Local workstation
  Four CSVs -> Python validation + SQLite deduplication -> DuckDB + report
                                                        -> optional ML report
  Browser -> loopback launcher -> local Studio -> temporary validated pair

Hosted demonstration
  Browser -> Vercel static frontend
          -> HTTPS -> Render FastAPI (one worker, aggregate queries)
                        -> private mounted version directory, read only to app
```

## Owner setup after approval

1. Build and validate a version privately with the CLI in the [README](../README.md). Run the independent checker and optionally generate the [analysis report](CLINICAL_INTELLIGENCE.md). Never upload the challenge CSVs to the public app. Prefer a separately approved synthetic fixture. If permission is unclear, leave the service empty.
2. On Render create a Python web service from the verified main revision. Use the repository root and set `PYTHON_VERSION=3.13.2` for the tested version. Use `python -m pip install -r requirements.txt`. Set the health check to `/health` and use the start command below. Render requires a listener on all interfaces. See [web services](https://render.com/docs/web-services) and [Python selection](https://render.com/docs/python-version).
3. Set `CLINQUERY_ENV=hosted`. Attach a private persistent disk if using provisioned data. Choose a mount such as `/var/data`. Use an approved private administrative channel to provision the files under a new version directory. Set the two paths below. Stop the service for changes, verify both files, then restart. Never place these files under the web root.
4. On Vercel import the same revision. Set root **frontend**, framework **Vite**, Node **24**, install **npm ci**, build **npm run build**, output **dist**. Set `VITE_API_URL` to the Render HTTPS origin without a trailing slash and rebuild. Navigation uses in-page state at the root, so no rewrite configuration is needed. [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite).
5. Set the exact Vercel HTTPS origin on Render using `CLINQUERY_ORIGINS`. Restart and run the checklist below. Avoid wildcard preview origins.

```sh
python -m uvicorn src.api:app --host 0.0.0.0 --port "$PORT" --workers 1 --no-access-log --no-proxy-headers
```

## Configuration

| Variable | Scope and meaning |
| --- | --- |
| VITE_API_URL | Public frontend build setting. Leave unset for the single-origin local launcher. Never prefix a secret with VITE_. |
| PORT, PYTHON_VERSION | Render supplies the port. Pin Python explicitly. |
| CLINQUERY_ENV, RENDER | Local is the default. Any other environment value or a nonempty RENDER marker disables Studio, external AI and on-demand ML. |
| CLINQUERY_ORIGINS | Comma-separated exact allowed origins. Hosted defaults to none. CORS controls browsers and does not authenticate visitors. |
| CLINQUERY_DB | Absolute path such as /var/data/v1/clean.duckdb. Local default outputs/clean.duckdb. |
| CLINQUERY_REPORT | Matching /var/data/v1/pipeline_report.json. Local default outputs/pipeline_report.json. These two paths configure the storage directory. Optional intelligence_report.json belongs beside the report. |
| CLINQUERY_HMAC_KEY | Private build environment only. Unset generates an ephemeral random key. Date offsets use a separate derived key with --shift-dates. No key needed to serve a processed pair. |
| CLINQUERY_STUDIO_ROOT, CLINQUERY_STUDIO_TOKEN | Together enable administration only in local mode. The launcher supplies both. Keep unset on Render. |
| CLINQUERY_FILE_MIB, CLINQUERY_TOTAL_MIB | Local positive integer caps, 384 per file and 512 overall by default. |
| GEMINI_API_KEY, GOOGLE_API_KEY, CLINQUERY_GEMINI_MODEL | Optional for local interpretation only. Keep credentials server-side. Confirm current provider access and model support before enabling. |

## Storage and recovery

Render storage outside a [persistent disk](https://render.com/docs/disks) can disappear on restart or redeploy. Use one process and one immutable version directory per release. The configured paths select the active hosted pair on every start. Back up both together under restricted access. Verify run ID and date mode before cutover. Roll back by restoring both paths to the previous verified pair and restarting. Discard unmatched ML reports. Remove obsolete versions only after recovery testing.

The local launcher processes one job at a time with eight builds per session. Uploaded source files use private system temporary storage and are removed after processing. Temporary candidates and activation expire at shutdown. After a crash inspect and remove orphaned private temporary directories once no worker is active. Run the CLI to retain durable artifacts. Maintain scratch space for source data, staging, old and new databases and backups.

The supplied input occupied about 325 MiB locally, with about 16 MiB for one cleaned database. CLI builds took about 21 seconds. Earlier isolated tests measured around 619 MiB peak pipeline RSS and 194 MiB peak analysis RSS. These are workstation measurements, not capacity guarantees. Size the host from representative load tests. Precompute offline. No hosting tier is assumed sufficient.

## Verification and troubleshooting

- GET /health should return ok even without files. GET /stats returns 503 for missing or mismatched pairs. Check mount, filenames, permissions and versions if Home shows no active dataset.
- Check /studio-status is disabled and /pipeline/options fails even with a token. Test rejection of an unapproved browser origin. Check production assets contain only public configuration.
- Run Challenge Benchmark against the approved fixture, compare its known result, confirm small counts are hidden, then export a receipt and run the isolated safety checks. A missing intelligence report leaves analysis unavailable.
- For a connection error, confirm HTTPS, the exact origin, the Vite build-time variable and the Render listener. Redeploy the frontend after changing its URL.
- Hosted requests share a per-process limit of 120 per minute and four concurrent handlers, excluding health. POST bodies require Content-Length up to 8 KiB. A 429 means retry later. Add gateway authentication, per-user quotas, body limits and reviewed releases before wider access. Public aggregates remain vulnerable to repeated-query differencing. Never treat this prototype as production clinical infrastructure.
