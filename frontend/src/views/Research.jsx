import {
  Filter,
  Target,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { official } from "./Console";
import { downloadReceipt } from "../api";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import AnimatedNumber, {
  indexLabel,
  number,
} from "../components/AnimatedNumber";

const examples = [
  ["5.7%", "10 days later", "The value must exceed 5.7%.", false],
  ["6.1%", "Same day", "The test must be on a later day.", false],
  ["5.8%", "1 day later", "Both the value and timing qualify.", true],
];
const stages = [
  [
    "all",
    "All patients",
    "Start with every distinct patient accepted by the pipeline. Each patient counts once, regardless of how many records they have.",
  ],
  [
    "diagnosed",
    "Type 2 diabetes",
    "Include type 2 diabetes recorded under SNOMED 44054006 at any time, even after the first prescription.",
  ],
  [
    "first_rx",
    "Started metformin",
    "Use the earliest START date across all metformin prescriptions. Read calendar dates as written so a timezone conversion cannot move an event to another day.",
  ],
  [
    "adults",
    "Age ≥ 18 at first start",
    "The first metformin date must fall on or after the patient’s eighteenth birthday. A later prescription cannot make an earlier start eligible.",
  ],
  [
    "qualified",
    "Later HbA1c > 5.7%",
    "Require a numeric HbA1c (LOINC 4548-4) strictly above 5.7% on a strictly later calendar day. Same-day tests and exactly 5.7% are excluded.",
  ],
];

export default function Research({ stats, load, comparison }) {
  const [research, setResearch] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run() {
    setError("");
    setBusy(true);
    setResearch(null);
    try {
      const result = await load("/research-question");
      if (stats.run_id && result.runId !== stats.run_id)
        throw Error("Dataset changed. Refresh to continue.");
      setResearch(result);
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
          <h1>Challenge Benchmark</h1>
          <p>
            Dumroo Problem 3 · Count adults once, using their first prescription
            and a later blood sugar test.
          </p>
        </div>
      </header>
      <section className="challenge">
        <div>
          <div className="eyebrow">
            <Target />
            Official research question
          </div>
          <blockquote>
            How many patients aged 18 or over when they started metformin, with
            type 2 diabetes, had at least one HbA1c above 5.7% after their first
            metformin date?
          </blockquote>
          <div className="actions">
            <button className="action" disabled={busy} onClick={run}>
              {busy ? "Counting…" : "Run benchmark"}
            </button>
            {research?.patient_count != null && (
              <button
                className="secondary"
                onClick={() =>
                  downloadReceipt(load, {
                    body: official,
                    runId: research.runId,
                  }).catch((e) => setError(e.message))
                }
              >
                Export research receipt
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <aside className="decision">
          <b>Active dataset {stats.run_id?.slice(0, 8)}</b>
          {research ? (
            <div className="count" role="status">
              {research.patient_count == null ? (
                "Result hidden for privacy. This question matches a group smaller than the minimum permitted size."
              ) : (
                <>
                  <strong>{research.patient_count.toLocaleString()}</strong>{" "}
                  unique patients
                </>
              )}
            </div>
          ) : (
            <p>
              {busy
                ? "Counting unique patients…"
                : "Run the benchmark to see how many patients meet every criterion."}
            </p>
          )}
          <p>Groups smaller than ten are hidden.</p>
        </aside>
      </section>
      {!research && (
        <ol className="pathway">
          {[
            ["Type 2 diabetes", "Diagnosis recorded on any date"],
            ["First prescription", "Earliest metformin start"],
            ["Adult at start", "At least 18 on that date"],
            ["Later HbA1c", "Above 5.7% on a later day"],
          ].map(([label, note], i) => (
            <li key={label}>
              <span>0{i + 1}</span>
              <b>{label}</b>
              <p>{note}</p>
            </li>
          ))}
        </ol>
      )}
      {research?.patient_count != null && comparison && (
        <p>
          Same input files · Original {comparison.original} · Protected dates{" "}
          {comparison.shifted}
        </p>
      )}
      {research?.patient_count != null && (
        <Funnel stats={stats} research={research} />
      )}
      <details className="guide">
        <summary>Explain calculation</summary>
        {stages.map(([id, label, detail]) => (
          <p key={id}>
            <b>{label}</b> · {detail}
          </p>
        ))}
        <p>
          For example, starting at 17 and refilling at 19 fails the age rule.
          Two qualifying tests count once. A later diagnosis still qualifies.
        </p>
      </details>
      <details className="guide">
        <summary>View research definition</summary>
        <pre>{JSON.stringify(official, null, 2)}</pre>
      </details>
    </>
  );
}

function Funnel({ stats, research }) {
  const [active, setActive] = useState(0);
  const reduced = useReducedMotion();
  if (!research.funnel || !stats.tables)
    return <p className="notice alert">{research.reason || stats.reason}</p>;
  const counts = {
    all: stats.tables.patients.accepted_rows,
    ...research.funnel,
  };
  const [key, label, detail] = stages[active];
  return (
    <>
      {stats.tables.patients.accepted_rows - research.funnel.diagnosed > 0 &&
      stats.tables.patients.accepted_rows - research.funnel.diagnosed < 10 ? (
        <p>Stage comparison hidden for privacy.</p>
      ) : (
        <section className="cohort">
          <div className="between">
            <h2>
              <Filter />
              Cohort narrowing
            </h2>
            <div className="pager">
              <button disabled={!active} onClick={() => setActive(active - 1)}>
                <ArrowLeft />
                Prev
              </button>
              <button
                disabled={active === stages.length - 1}
                onClick={() => setActive(active + 1)}
              >
                Next
                <ArrowRight />
              </button>
            </div>
          </div>
          {stages.map(([stage, title], i) => {
            const width = (1000 * counts[stage]) / counts.all;
            const prior = i ? counts[stages[i - 1][0]] : counts.all;
            const previous = (1000 * prior) / counts.all;
            return (
              <button
                key={stage}
                className="cohort-row"
                aria-pressed={active === i}
                onClick={() => setActive(i)}
              >
                <span className="mono">{indexLabel(i)}</span>
                <span>
                  {title}
                  <small>
                    {i
                      ? ((counts[stage] / prior) * 100).toFixed(1) +
                        "% retained · " +
                        number(prior - counts[stage]) +
                        " dropped"
                      : "Starting population"}
                  </small>
                </span>
                <svg
                  viewBox="0 0 1000 26"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <pattern
                      id={"loss" + i}
                      width="9"
                      height="9"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M0 9L9 0"
                        stroke="var(--secondary)"
                        strokeWidth="1.5"
                      />
                    </pattern>
                  </defs>
                  <rect width="1000" height="26" fill="var(--surface)" />
                  <motion.rect
                    fill="var(--forest)"
                    height="26"
                    initial={{ width: 0 }}
                    animate={{ width }}
                  />
                  <motion.rect
                    x={width}
                    height="26"
                    width={previous - width}
                    fill={"url(#loss" + i + ")"}
                    animate={{ opacity: active === i ? 0.62 : 0.16 }}
                  />
                </svg>
                <b>{number(counts[stage])}</b>
              </button>
            );
          })}
          <div className="stage-note" aria-live="polite">
            <div className="display">
              <AnimatedNumber value={counts[key]} />
            </div>
            <motion.div
              key={key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.32 }}
            >
              <h3>{label}</h3>
              <p>{detail}</p>
            </motion.div>
          </div>
        </section>
      )}
      <section className="guide">
        <div className="between">
          <h2>Illustrative boundary cases</h2>
          <span className="mono">Illustrative rule examples · Fictional</span>
        </div>
        <p>
          Each example assumes type 2 diabetes and age ≥ 18 at first metformin
          start.
        </p>
        <div className="triptych">
          {examples.map(([value, day, note, included]) => (
            <div key={value} className={included ? "valid" : "invalid"}>
              <div className="mono">
                {included ? (
                  <>
                    <CheckCircle2 /> Included
                  </>
                ) : (
                  <>
                    <XCircle /> Excluded
                  </>
                )}
              </div>
              <h3>
                HbA1c {value} · {day}
              </h3>
              <p>{note}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
