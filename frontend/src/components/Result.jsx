import { motion } from "framer-motion";
import AnimatedNumber from "./AnimatedNumber";

export default function Result({ result, busy }) {
  return (
    <aside className="result" role="status">
      <div className="mono">Query result</div>
      {!result ? (
        <div className="empty-result">
          {busy
            ? "Counting distinct patients…"
            : "Run a query to see the aggregate count."}
        </div>
      ) : result.status === "suppressed" ? (
        <div className="redaction alert">
          <motion.svg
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
            <h2>SUPPRESSED</h2>
            <p>{result.reason}</p>
          </div>
        </div>
      ) : (
        <div className="released">
          <div className="display">
            <AnimatedNumber value={result.patient_count} />
          </div>
          <h2>Qualifying patients</h2>
          <div className="mono seal">Aggregate only · Safe to release</div>
        </div>
      )}
    </aside>
  );
}
