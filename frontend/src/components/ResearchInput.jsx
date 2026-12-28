import { useEffect, useState } from "react";

const fallbackExamples = [
  {
    id: "diagnosis",
    title: "Diagnosis",
    question: "How many patients have type 2 diabetes?",
    rationale: "Uses SNOMED CT 44054006 across any diagnosis date.",
  },
  {
    id: "med-age",
    title: "Medication and age",
    question: "How many patients started metformin at age 40 or older?",
    rationale: "Filters by earliest metformin initiation date.",
  },
  {
    id: "lab-window",
    title: "Lab within 90 days",
    question: "Count patients who had HbA1c above 6% within 90 days after starting metformin.",
    rationale: "Bounded post-initiation laboratory window.",
  },
];

export default function ResearchInput({ load, apply, busy }) {
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState("offline");
  const [optIn, setOptIn] = useState(false);
  const [providerStatus, setProviderStatus] = useState(null);
  const [recommendations, setRecommendations] = useState(fallbackExamples);
  const [review, setReview] = useState(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    load("/interpret/status")
      .then((data) => {
        if (active) setProviderStatus(data);
      })
      .catch(() => {});
    load("/recommendations")
      .then((data) => {
        if (active && data.recommendations?.length) setRecommendations(data.recommendations);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [load]);

  async function interpret(event) {
    event.preventDefault();
    setReview(null);
    setPending(true);
    try {
      const payload =
        mode === "ai"
          ? { question, mode: "ai", external_opt_in: optIn }
          : { question, mode: "offline" };
      setReview(await load("/interpret", payload));
    } catch (error) {
      setReview({ message: error.message, method: mode, status: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="guide">
      <summary>Interpret a research question</summary>
      <p>
        Choose a recommended study or enter your own question. Both offline parsing and optional
        external AI produce a structured definition for your review—neither executes queries
        automatically or accesses patient records.
      </p>

      <div className="mode-strip" role="radiogroup" aria-label="Interpretation method">
        <button
          type="button"
          role="radio"
          aria-checked={mode === "offline"}
          onClick={() => {
            setMode("offline");
            setReview(null);
          }}
        >
          Offline deterministic
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "ai"}
          onClick={() => {
            setMode("ai");
            setReview(null);
          }}
        >
          External AI (optional)
        </button>
        {providerStatus && (
          <span className="mono mode-status">
            {providerStatus.configured
              ? `${providerStatus.provider} configured · opt-in required`
              : "No external API key · offline active"}
          </span>
        )}
      </div>

      {mode === "ai" && (
        <div className="ai-boundary">
          <p>
            Only your sanitized question text, public clinical codes, and query schema are sent to
            the external provider. Patient records, CSVs, databases, and logs are never transmitted.
          </p>
          <label className="studio-checkbox">
            <input
              type="checkbox"
              checked={optIn}
              onChange={(e) => setOptIn(e.target.checked)}
            />
            I confirm this question contains no patient identifiers and opt in to external AI
            interpretation.
          </label>
        </div>
      )}

      <div className="examples">
        {recommendations.map((rec) => (
          <button
            key={rec.id}
            type="button"
            title={rec.rationale}
            disabled={pending}
            onClick={() => {
              setQuestion(rec.question);
              setReview(null);
            }}
          >
            {rec.title}
          </button>
        ))}
      </div>

      <form onSubmit={interpret}>
        <label>
          Research question
          <input
            disabled={pending}
            required
            maxLength={400}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              setReview(null);
            }}
            placeholder="How many patients have type 2 diabetes?"
          />
        </label>
        <button
          className="action"
          disabled={pending || busy || (mode === "ai" && !optIn)}
        >
          {pending
            ? "Interpreting…"
            : mode === "ai"
              ? "Interpret with external AI"
              : "Interpret locally"}
        </button>
      </form>

      {review && (
        <div className="translation" aria-live="polite">
          <p className="mono review-meta">
            Method: {review.method || mode}
            {review.provider_status ? ` · Status: ${review.provider_status}` : ""}
            {review.blocked_reason ? ` · Blocked: ${review.blocked_reason}` : ""}
          </p>
          <p>{review.message}</p>
          {review.definition && (
            <>
              <pre>{JSON.stringify(review.definition, null, 2)}</pre>
              <button type="button" onClick={() => apply(review.definition)}>
                Use this definition
              </button>
            </>
          )}
        </div>
      )}
    </details>
  );
}
