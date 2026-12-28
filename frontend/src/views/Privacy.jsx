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
          <span>{test.handled}</span>
          <motion.b
            className={"mono " + (test.status === "caught" ? "" : "alert")}
            initial={reduced ? false : { clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: "inset(0 0% 0 0)" }}
          >
            {test.status === "caught" ? <ShieldCheck /> : <Lock />}
            {test.status}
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
      <header className="study-intro"><div><h1>Privacy Lab</h1>
      <p>Live queries suppress small cohorts. The verification suite uses synthetic inputs. The attack simulator compares fictional policies.</p></div></header>
      <Transform />
      <section className="verification">
        <div className="between">
          <div>
            <h2>
              <ShieldCheck />
              Automated bad-input verification
            </h2>
            <p>
              Test invalid records and a small-cohort query on synthetic data.
            </p>
          </div>
          <button className="action" disabled={busy} onClick={verify}>
            <Play />
            {busy ? "Verifying…" : "Run Verification Suite"}
          </button>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {report && <Audit report={report} />}
      </section>
      {demo && <Differencing demo={demo} />}
    </>
  );
}
