# Privacy design

The pipeline replaces each source patient identifier with a hexadecimal HMAC-SHA256 digest. The same key makes identifiers linkable across runs. Set CLINQUERY_HMAC_KEY for that behavior. Without it, the CLI generates a random key per run. The pipeline neither stores nor prints the key. Protect the key, source files, database, and report separately from public clients.

An allowlist removes names, SSNs, addresses, geographic fields, encounter IDs and descriptions. The clean database retains pseudonymous longitudinal records. Rejection details contain only a fixed source filename, logical record number and fixed reason. Someone with the original file can use the record number to locate a rejected record.

Optional shifting adds one deterministic offset from −365 to +365 days to a patient's dates, including the derived eighteenth birthday. A separate derived key determines the offset so the stored pseudonym does not encode it. This preserves within-patient ordering and intervals. Age at medication start is computed before shifting. Across patients, shifted dates may no longer have their original order. A known source date paired with its shifted date reveals that patient's offset.

The query endpoint returns distinct patient counts. Cohorts below ten, including empty cohorts, receive the same suppression response. The research endpoint suppresses the entire funnel if any stage falls below ten. The code catalog lists at most 100 entries per category, each covering at least ten patients. Lab unit choices independently require ten distinct patients and a reviewed unit label. Pipeline statistics describe processing volumes, so a rejection count can be small. Raw records and the row-level rejection ledger stay off the API.

Threshold suppression alone permits differencing. For example, two allowed counts of 21 and 20 can reveal that one person meets the distinguishing condition. A deployment could restrict queries to reviewed cohorts, suppress complementary cells and track overlapping releases across users. A formal differential privacy mechanism with an enforced privacy budget would be another design. These controls and authentication are outside the current local API. Localhost CORS supports browser clients and does not authenticate callers.

The clean database is pseudonymous. Dates, rare clinical histories and repeated releases can support linkage. Run the service on loopback for the local demo and keep row-level artifacts private.

The pipeline rejects codes outside the supported formats and unit text outside its reviewed vocabulary. Code-shape checks alone cannot verify terminology membership or detect every identifier embedded as a plausible code. Use trusted synthetic exports and keep the database private.

The report and database share a random run ID. With a missing or mismatched pair, the stats endpoint returns HTTP 503. Publish new runs while the local API is stopped. Each file is replaced atomically, and the pair shares a validation check rather than a cross-file transaction.

Studio requires explicit enablement, a local client, a matching token and a loopback origin for browser requests. Opaque handles resolve beneath a configured trusted root, with symlinks rejected. New artifacts live in private temporary folders until validation and activation. Restarting the local single-worker service restores the configured artifact pair.

Progression withholds a stage when a released result would reveal a difference of one to nine. This safeguard applies to stages in the same response. Separate requests, independently known totals or overlapping histories can still reveal information. The fictional Privacy Lab policies do not affect ordinary query execution.

The interpreter checks complete phrases against an offline grammar. Offline mode sends no question or dataset content to an AI provider. Receipts accept only publication-approved concepts, use the checked run ID, and carry a sanitized aggregate result. Keep server access logging disabled during local demos.

The dashboard sends the producing run ID when exporting a receipt. The API refuses export if activation changed the current dataset. Later-day observation filters require an explicit medication anchor.

## Clinical intelligence & external AI privacy boundaries

- **Distinct-patient & secondary suppression (`src/intelligence.py`)**: Every anomaly subgroup and histogram bin checks both observation count (`>= 10`) and distinct patient count (`>= 10`), plus complementary counts (`>= 10`). Secondary suppression prevents reconstructing a single suppressed histogram bin from `numeric_count` or reconstructing `iforest_only` from `iforest_flagged - consensus`.
- **Conservative external AI boundary (`src/ai_interpret.py`)**: External AI interpretation requires explicit per-request opt-in (`external_opt_in: true`), blocks PII/SQL/prompt injection/named entities, and enforces approved cohort-counting intent and clinical vocabulary locally before any external call. Raw CSVs, databases, and patient records are never transmitted.

## Local import boundary

Use one trusted workstation. The launcher opens the built UI on loopback with a one-use random fragment valid for 90 seconds. The app removes it from the address bar and exchanges it on the exact local origin for a memory-only bearer token. The launcher retains a mode-0600 recovery copy under ignored outputs. Keep browser history, extensions, processes and the local account private. Restart the launcher to rotate access. No browser storage is required.

Uploads require authorization and synthetic confirmation. The client sends the four files in schema order as a Blob with a size manifest. The server enforces the exact manifest, Content-Length, limits, exclusive file creation in a private directory, header validation and one active processing job. Private temporary uploads are removed on success and failure. Compare runs only by private file digests. Never edit approved folders during processing. Confirmation cannot establish that records are fictional. Use only approved synthetic sources.

Hosted mode disables all Studio routes, external interpretation and analysis creation. Read access requires a consistent artifact pair. Rate limits reduce abuse but cannot stop repeated-query inference. See the [deployment guide](DEPLOYMENT_GUIDE.md).
