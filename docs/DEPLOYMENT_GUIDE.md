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
                        -> regenerated private temporary fixture
```

## Render dashboard

1. Choose **New → Web Service → Git Provider** and select ClinQuery and the deployment-ready branch. Leave **Root Directory** blank and select **Python**.
2. Choose **Free**. Leave persistent disk and pre-deploy command unset.
3. Set **Build Command** to `python -m pip install -r requirements.txt`. Set **Start Command** to `python -m scripts.start_hosted_demo`.
4. Under **Environment**, set `PYTHON_VERSION=3.13.2` and `CLINQUERY_ENV=hosted`. Leave `PORT` managed by Render. The launcher forces hosted mode and binds to `0.0.0.0:$PORT`.
5. Under **Advanced**, set **Health Check Path** to `/health`. Deploy, wait for live status and copy the HTTPS service origin. Verify `/health` and `/stats` both return 200. [Render web services](https://render.com/docs/web-services) · [Python selection](https://render.com/docs/python-version)

## Vercel dashboard

1. Choose **Add New → Project** and import the same repository revision. Use root **frontend**, preset **Vite**, Node **24.x**, install **npm ci**, build **npm run build**, output **dist**.
2. Add the Production variable `VITE_API_URL` with the Render HTTPS origin, with no trailing slash. Deploy and copy the stable production Vercel origin. The app switches tabs in memory at `/`, so SPA rewrite rules are unnecessary. [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite)
3. In Render **Environment**, set `CLINQUERY_ORIGINS` to the exact Vercel production HTTPS origin, with no trailing slash. Save and deploy so the value takes effect. Add other explicitly trusted origins as comma-separated entries if needed. Routine public research uses no token.

## Generated fixture and free-tier sizing

The launcher generates the existing ten-patient fictional test fixture in a private temporary directory and runs the regular pipeline before binding the port. DuckDB and its matching report are rebuilt together on every process start. Free-tier filesystem loss and cold starts are expected. No disk, dataset upload or build artifact is required. Do not upload the Dumroo sample or provision secrets. Do not set `CLINQUERY_DB`, `CLINQUERY_REPORT`, Studio variables or Gemini variables for this launcher. [Render Free limits](https://render.com/docs/free)

The hosted benchmark computes **10** from the fixture. The original sample still computes **66** locally via the regular pipeline and independent checker. The small fixture used about **97 MiB** backend RSS after local smoke checks. That snapshot excludes transient child-process peaks and does not guarantee Render capacity. Check the instance memory shown in Render and monitor memory during cold starts and Safety Tests. The approximately 619 MiB local peak for full-sample processing makes that workload unsuitable for a 512 MB instance. [Render pricing](https://render.com/pricing)

Hosted startup disables Studio, uploads, external AI and on-demand ML. Test `/studio-status` for `{"enabled":false}` and `POST /pipeline/upload` for 404. In the Vercel UI run the benchmark, run a diagnosis query and export a receipt. The public API can still be queried directly. CORS limits browser origins and does not authenticate API clients.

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

## Storage for separate, operator-managed services

The public demo needs no persistent storage. For a separate, explicitly approved service, Render storage outside a [persistent disk](https://render.com/docs/disks) can disappear on restart or redeploy. Use one process and one immutable version directory per release. The configured paths select the active hosted pair on every start. Back up both together under restricted access. Verify run ID and date mode before cutover. Roll back by restoring both paths to the previous verified pair and restarting. Discard unmatched ML reports. Remove obsolete versions only after recovery testing.

The local launcher processes one job at a time with eight builds per session. Uploaded source files use private system temporary storage and are removed after processing. Temporary candidates and activation expire at shutdown. After a crash inspect and remove orphaned private temporary directories once no worker is active. Run the CLI to retain durable artifacts. Maintain scratch space for source data, staging, old and new databases and backups.

The supplied input occupied about 325 MiB locally, with about 16 MiB for one cleaned database. CLI builds took about 21 seconds. Earlier isolated tests measured around 619 MiB peak pipeline RSS and 194 MiB peak analysis RSS. These are workstation measurements, not capacity guarantees. Size the host from representative load tests. Precompute offline. No hosting tier is assumed sufficient.

## Verification and troubleshooting

- GET /health should return ok even without files. GET /stats returns 503 for missing or mismatched pairs. Check mount, filenames, permissions and versions if Home shows no active dataset.
- Check /studio-status is disabled and /pipeline/options fails even with a token. Test rejection of an unapproved browser origin. Check production assets contain only public configuration.
- Run Challenge Benchmark against the approved fixture, compare its known result, confirm small counts are hidden, then export a receipt and run the isolated safety checks. A missing intelligence report leaves analysis unavailable.
- For a connection error, confirm HTTPS, the exact origin, the Vite build-time variable and the Render listener. Redeploy the frontend after changing its URL.
- Hosted requests share a per-process limit of 120 per minute and four concurrent handlers, excluding health. POST bodies require Content-Length up to 8 KiB. A 429 means retry later. Add gateway authentication, per-user quotas, body limits and reviewed releases before wider access. Public aggregates remain vulnerable to repeated-query differencing. Never treat this prototype as production clinical infrastructure.
