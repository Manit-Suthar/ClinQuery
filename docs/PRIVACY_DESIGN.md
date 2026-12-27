# Privacy design

The pipeline replaces each source patient identifier with a hexadecimal HMAC-SHA256 digest. The same key makes identifiers linkable across runs. Set CLINQUERY_HMAC_KEY for that behavior. Without it, the CLI generates a random key per run. The pipeline neither stores nor prints the key. Protect the key, source files, database, and report separately from public clients.

An allowlist removes names, SSNs, addresses, geographic fields, encounter IDs and descriptions. The clean database retains pseudonymous longitudinal records. Rejection details contain only a fixed source filename, logical record number and fixed reason. Someone with the original file can use the record number to locate a rejected record.

Optional shifting adds one deterministic offset from −365 to +365 days to a patient's dates, including the derived eighteenth birthday. This preserves within-patient ordering and intervals. Age at medication start is computed before shifting. Across patients, shifted dates may no longer have their original order. A known source date paired with its shifted date reveals that patient's offset.

The query endpoint returns distinct patient counts. Cohorts below ten, including empty cohorts, receive the same suppression response. The research endpoint suppresses the entire funnel if any stage falls below ten. The code catalog lists at most 100 entries per category, each covering at least ten patients. Pipeline statistics describe processing volumes, so a rejection count can be small. Raw records and the row-level rejection ledger stay off the API.

Threshold suppression alone permits differencing. For example, two allowed counts of 21 and 20 can reveal that one person meets the distinguishing condition. A deployment could restrict queries to reviewed cohorts, suppress complementary cells and track overlapping releases across users. A formal differential privacy mechanism with an enforced privacy budget would be another design. These controls and authentication are outside the current local API. Localhost CORS supports browser clients and does not authenticate callers.

The clean database is pseudonymous. Dates, rare clinical histories and repeated releases can support linkage. Run the service on loopback for the local demo and keep row-level artifacts private.
