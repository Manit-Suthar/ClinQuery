import { motion } from "framer-motion";
import { Lock, Unlock, AlertTriangle } from "lucide-react";
import { translate, Inspector } from "./QueryTools";
import AnimatedNumber, { number } from "./AnimatedNumber";

function Metrics({ stats, research, count, query }) {
  const total = stats.tables?.patients.accepted_rows;
  const diabetes = research.funnel?.diagnosed;
  const delta =
    research.patient_count == null ? null : count - research.patient_count;
  const share = (n) => ((100 * count) / n).toFixed(2) + "%";
  return (
    <dl className="comparisons">
      {total > 0 && (
        <div>
          <dt>Of all patients</dt>
          <dd>{share(total)}</dd>
        </div>
      )}
      {query.diagnosis_code === "44054006" && diabetes > 0 && (
        <div>
          <dt>Of type 2 diabetes cohort</dt>
          <dd>{share(diabetes)}</dd>
        </div>
      )}
      {delta != null && (
        <div>
          <dt>Against official cohort</dt>
          <dd>
            {delta === 0
              ? "Matches official"
              : (delta > 0 ? "+" : "") + number(delta)}
          </dd>
        </div>
      )}
    </dl>
  );
}

export default function Result({ entry, busy, query, stats, research, error }) {
  const result = entry?.response;
  return (
    <aside className="result" role="status">
      <div className="translation">
        <div className="mono">Query in plain English</div>
        <p>{translate(query)}</p>
      </div>
      {error ? (
        <p className="alert" role="alert">
          <AlertTriangle /> {error}
        </p>
      ) : !result ? (
        <div className="empty-result">
          {busy
            ? "Counting distinct patients…"
            : "Run a query to see the aggregate count."}
        </div>
      ) : result.status === "suppressed" ? (
        <div className="redaction alert">
          <motion.svg
            className="curtain"
            width="100%"
            height="100%"
            aria-hidden="true"
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
          >
            <defs>
              <pattern
                id="redact"
                width="12"
                height="12"
                patternUnits="userSpaceOnUse"
              >
                <path d="M0 12L12 0" stroke="currentColor" strokeWidth="2" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#redact)" />
          </motion.svg>
          <div>
            <h2>
              <Lock /> SUPPRESSED
            </h2>
            <p>{result.reason}</p>
          </div>
        </div>
      ) : (
        <div className="released">
          <div className="display">
            <AnimatedNumber value={result.patient_count} />
          </div>
          <h2>Qualifying patients</h2>
          <div className="mono seal">
            <Unlock />
            Aggregate only · Safe to release
          </div>
        </div>
      )}
      {result?.patient_count >= 10 && result.status !== "suppressed" && (
        <Metrics
          stats={stats}
          research={research}
          count={result.patient_count}
          query={entry.body}
        />
      )}
      {entry && <Inspector entry={entry} />}
    </aside>
  );
}
