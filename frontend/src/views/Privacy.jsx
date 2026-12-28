import {
  Play,
  ShieldCheck,
  FileWarning,
  ShieldAlert,
  Lock,
  EyeOff,
} from "lucide-react";
import Transform from "../components/Transform";
import { useState, useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import Differencing from "../components/Differencing";
import { indexLabel } from "../components/AnimatedNumber";

const risks = {
  wrong_hba1c_unit: "A different unit changes the threshold.",
  invalid_date: "An impossible day breaks event ordering.",
  unknown_patient: "The record cannot be linked safely.",
  non_numeric_hba1c: "Text cannot be compared with a number.",
  privacy_threshold: "A tiny group could identify someone.",
};
function Audit({ report }) {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(reduced ? report.tests.length : 1);
  useEffect(() => {
    if (reduced || visible >= report.tests.length) return;
    const timer = setTimeout(() => setVisible((n) => n + 1), 180);
    return () => clearTimeout(timer);
  }, [visible, report, reduced]);
  return (
    <div className="audit" aria-live="polite">
      {report.tests.slice(0, visible).map((test, i) => (
        <motion.div
          className="entry"
          key={test.name}
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <span className="mono">{indexLabel(i)}</span>
          <b>
            {test.status === "caught" ? <FileWarning /> : <ShieldAlert />}
            {test.injected}
          </b>
          <span>
            {risks[test.name]} Expected to{" "}
            {test.name === "privacy_threshold"
              ? "hide the count"
              : "reject the row"}
            . Observed — {test.handled}
          </span>
          <motion.b
            className={"mono " + (test.status === "failed" ? "alert" : "")}
            initial={reduced ? false : { clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: "inset(0 0% 0 0)" }}
          >
            {test.status === "caught" ? <ShieldCheck /> : <Lock />}
            {["caught", "suppressed"].includes(test.status)
              ? "Passed"
              : "Failed"}
          </motion.b>
        </motion.div>
      ))}
      {visible === report.tests.length && (
        <motion.div
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{
            delay: reduced ? 0 : 0.25,
            duration: reduced ? 0 : 0.3,
          }}
          className="confirmation mono"
        >
          {report.pii_leak_detected === false ? (
            <>
              <EyeOff />
              No identifiers found in this synthetic audit
            </>
          ) : (
            <span className="alert">Check privacy results</span>
          )}
        </motion.div>
      )}
    </div>
  );
}

export default function Privacy({ load }) {
  const [report, setReport] = useState(null);
  const [demo, setDemo] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    load("/demo/differencing-attack")
      .then(setDemo)
      .catch((e) => setError(e.message));
  }, [load]);
  async function verify() {
    setReport(null);
    setError("");
    setBusy(true);
    try {
      setReport(await load("/demo/bad-inputs"));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="study-intro">
        <div>
          <h1>Privacy &amp; Safety</h1>
          <p>
            Test safeguards on fictional records and see where small groups can
            still be identified.
          </p>
        </div>
      </header>
      <ol className="pathway">
        <li>
          <span>01</span>
          <b>Remove identifiers</b>
          <p>Exclude names and addresses.</p>
        </li>
        <li>
          <span>02</span>
          <b>Link records</b>
          <p>Use stable replacement IDs.</p>
        </li>
        <li>
          <span>03</span>
          <b>Protect dates</b>
          <p>Optionally move each patient’s dates together.</p>
        </li>
        <li>
          <span>04</span>
          <b>Limit results</b>
          <p>Only show groups of ten or more.</p>
        </li>
      </ol>
      <details className="guide">
        <summary>How identifiers are replaced</summary>
        <Transform />
      </details>
      <section className="verification">
        <div className="between">
          <div>
            <h2>
              <ShieldCheck />
              Five safety checks
            </h2>
            <p>
              Test four invalid records and one small group. The active dataset
              stays unchanged.
            </p>
          </div>
          <button className="action" disabled={busy} onClick={verify}>
            <Play />
            {busy ? "Verifying…" : "Run Safety Tests"}
          </button>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {report && <Audit report={report} />}
      </section>
      <p>
        These protections cannot guarantee anonymity. Two permitted counts can
        expose a single person by subtraction. Explore this fictional example.
        The live service does not track every overlapping query.
      </p>
      {demo && <Differencing demo={demo} />}
    </>
  );
}
