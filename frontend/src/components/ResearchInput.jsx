import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CheckCircle2, Download, Lock, Play } from "lucide-react";
import { downloadReceipt } from "../api";

const examples = [
  ["Type 2 diabetes", "How many patients have type 2 diabetes?"],
  ["Prediabetes", "How many patients have prediabetes?"],
  ["Metformin", "How many patients were prescribed metformin?"],
  ["HbA1c above 6%", "How many patients had HbA1c above 6%?"],
  [
    "Metformin after age 40",
    "How many patients started metformin after age 40?",
  ],
];
const diagnoses = { 44054006: "Type 2 diabetes", 15777000: "Prediabetes" };
const operators = {
  ">": "above",
  ">=": "at least",
  "=": "equal to",
  "<": "below",
  "<=": "at most",
};

function describe(q) {
  const codes =
    q.diagnosis_codes || (q.diagnosis_code ? [q.diagnosis_code] : []);
  const diagnosis = codes
    .map((code) => diagnoses[code])
    .join(q.diagnosis_mode === "all" ? " and " : " or ");
  const rows = [];
  const clauses = [];
  if (diagnosis) {
    rows.push(["Diagnosis", diagnosis], ["Diagnosis date", "Any date"]);
    clauses.push("have a recorded diagnosis of " + diagnosis.toLowerCase());
  }
  if (q.drug_name || q.min_age_at_drug != null) {
    const drug = q.drug_name || "any medication";
    rows.push(["Prescription", drug]);
    clauses.push("were prescribed " + drug);
    if (q.min_age_at_drug != null)
      rows.push(["Age at first prescription", q.min_age_at_drug + " or older"]);
  }
  if (q.lab_code || q.require_lab_after_drug) {
    const test = q.lab_code ? "HbA1c" : "Any lab measurement";
    const comparison = q.lab_operator
      ? " " +
        operators[q.lab_operator] +
        " " +
        q.lab_value +
        (q.lab_unit || "%")
      : "";
    const timing = q.require_lab_after_drug
      ? (q.max_days_after_drug
          ? "1–" + q.max_days_after_drug + " days after"
          : "A later day than") + " the first prescription"
      : "Any date";
    rows.push(
      ["Lab result", test + comparison],
      ["Minimum tests", q.min_observations || 1],
      ["Test date", timing],
    );
    clauses.push("had " + test + comparison);
  }
  rows.push(["Count", "Unique patients"]);
  const simple =
    clauses.length === 1 &&
    !q.min_age_at_drug &&
    !q.min_observations &&
    !q.require_lab_after_drug;
  const question = simple
    ? "How many unique patients " +
      (diagnosis ? "have " + diagnosis.toLowerCase() : clauses[0]) +
      "?"
    : "How many unique patients meet all these criteria?";
  return { question, rows };
}

function Review({ review, entry, stats, run, apply, busy, error, load }) {
  const [receiptError, setReceiptError] = useState("");
  const { question, rows } = describe(review.definition);
  const result = entry?.response;
  const section = useRef(null);
  useEffect(() => {
    section.current?.scrollIntoView({ block: "nearest" });
  }, [entry]);
  return (
    <section ref={section} className="definition" aria-live="polite">
      <div>
        <div className="eyebrow">
          <CheckCircle2 />
          Understood question
        </div>
        <h2>{question}</h2>
        {!entry && review.method === "offline" && <p>{review.message}</p>}
        {entry && review.definition.diagnosis_code === "15777000" && (
          <p>
            Based on a recorded diagnosis, without inferring prediabetes from a
            lab value.
          </p>
        )}
        {entry && review.definition.drug_name && (
          <p>Prescription history does not establish current use.</p>
        )}
        <h3>Research criteria</h3>
        <dl className="criteria">
          {rows.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <details>
          <summary>Technical details</summary>
          <pre>{JSON.stringify(review.definition, null, 2)}</pre>
        </details>
      </div>
      <aside className="decision">
        <b>Active dataset {stats.run_id?.slice(0, 8)}</b>
        {error ? (
          <p role="alert">{error}</p>
        ) : result?.status === "suppressed" ? (
          <p className="privacy-message">
            <Lock /> Result hidden for privacy. This question matches a group
            smaller than the minimum permitted size.
          </p>
        ) : result?.patient_count >= 10 ? (
          <>
            <h2 className="count">
              <strong>{result.patient_count.toLocaleString("en-US")}</strong>{" "}
              unique patients
            </h2>
            <p>Aggregate result · Minimum group size met</p>
          </>
        ) : (
          <p>
            Only group counts are returned. Groups smaller than ten stay hidden.
          </p>
        )}
        <div className="actions">
          {entry?.runId ? (
            <button
              className="action"
              onClick={() => {
                setReceiptError("");
                downloadReceipt(load, entry).catch((e) =>
                  setReceiptError(e.message),
                );
              }}
            >
              <Download />
              Download receipt
            </button>
          ) : (
            <button
              className="action"
              disabled={busy}
              onClick={() => run(review.definition, "Question")}
            >
              <Play />
              {busy ? "Counting…" : "Run query"}
            </button>
          )}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => apply(review.definition)}
          >
            Edit filters
          </button>
        </div>
        {receiptError && <p role="alert">{receiptError}</p>}
      </aside>
    </section>
  );
}

export default function ResearchInput({ load, busy, reset, ...controls }) {
  const [question, setQuestion] = useState("");
  const [external, setExternal] = useState(false);
  const [optIn, setOptIn] = useState(false);
  const [provider, setProvider] = useState(null);
  const [more, setMore] = useState([]);
  const [review, setReview] = useState(null);
  const [pending, setPending] = useState(false);
  const locked = pending || busy;
  const input = useRef(null);
  useEffect(() => {
    load("/interpret/status")
      .then(setProvider)
      .catch(() => {});
    load("/recommendations")
      .then((data) =>
        setMore(data.recommendations.map((r) => [r.title, r.question])),
      )
      .catch(() => {});
  }, [load]);
  function edit(value) {
    setQuestion(value);
    setReview(null);
    setOptIn(false);
    reset();
  }
  async function interpret(event) {
    event.preventDefault();
    reset();
    setReview(null);
    setPending(true);
    try {
      const body = external
        ? { question, mode: "ai", external_opt_in: optIn }
        : { question, mode: "offline" };
      setReview(await load("/interpret", body));
    } catch (e) {
      setReview({ message: e.message });
    } finally {
      setPending(false);
    }
  }
  function example([name, text]) {
    return (
      <button
        key={name}
        type="button"
        disabled={locked}
        aria-pressed={question === text}
        onClick={() => {
          edit(text);
          input.current.focus();
        }}
      >
        {name}
        <ArrowUpRight />
      </button>
    );
  }
  return (
    <>
      <section className="ask-layout">
        <form onSubmit={interpret}>
          <label htmlFor="research-text">Research question</label>
          <textarea
            ref={input}
            id="research-text"
            disabled={locked}
            required
            maxLength={400}
            rows={3}
            value={question}
            onChange={(e) => edit(e.target.value)}
            placeholder="How many patients have type 2 diabetes?"
          />
          <div className="actions">
            <button
              className="action"
              disabled={locked || !question.trim() || (external && !optIn)}
            >
              {pending
                ? "Interpreting…"
                : external
                  ? "Interpret with external AI"
                  : "Interpret locally"}
            </button>
            <span>
              {external ? "External AI" : "Offline"} · Review before counting
            </span>
          </div>
          {provider?.configured ? (
            <div>
              <label className="check">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={external}
                  onChange={(e) => {
                    edit(question);
                    setExternal(e.target.checked);
                  }}
                />
                Use optional external AI
              </label>
              {external && (
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={optIn}
                    onChange={(e) => {
                      setOptIn(e.target.checked);
                      reset();
                      setReview(null);
                    }}
                  />
                  I confirm there are no identifiers and consent to send this
                  screened question to the external provider.
                </label>
              )}
            </div>
          ) : (
            provider && (
              <p className="provider">
                External AI is not configured. Offline interpretation is
                available.
              </p>
            )
          )}
        </form>
        <aside className="examples">
          <h3>Try a question</h3>
          {examples.slice(0, 4).map(example)}
          <details>
            <summary>More examples</summary>
            {[examples[4], ...more].map(example)}
          </details>
        </aside>
      </section>
      {review?.definition ? (
        <Review {...controls} review={review} busy={busy} load={load} />
      ) : review ? (
        <p className="clarify" role="alert">
          {review.message}
        </p>
      ) : (
        <p className="ask-note">
          Ask about recorded diagnoses, metformin prescriptions or HbA1c
          percentages. You can specify age at first prescription, repeated tests
          and time windows. Never enter personal details.
        </p>
      )}
    </>
  );
}
