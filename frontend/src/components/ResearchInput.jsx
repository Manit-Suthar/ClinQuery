import { useState } from "react";

const examples = [
  ["Diagnosis", "How many patients have type 2 diabetes?"],
  ["Medication and age", "How many patients started metformin at age 40 or older?"],
  ["Lab within 90 days", "Count patients who had HbA1c above 6% within 90 days after starting metformin."],
];

export default function ResearchInput({load, apply, busy}) {
  const [question, setQuestion] = useState("");
  const [review, setReview] = useState(null);
  const [pending, setPending] = useState(false);
  async function interpret(event) {
    event.preventDefault();
    setReview(null);
    setPending(true);
    try { setReview(await load("/interpret", {question})); }
    catch (error) { setReview({message:error.message}); }
    finally { setPending(false); }
  }
  return <details className="guide">
    <summary>Interpret a research question</summary>
    <p>Use an example, then review the definition before running it.</p>
    <div className="examples">{examples.map(([label, text]) => <button key={label} type="button"
      disabled={pending} onClick={() => {setQuestion(text);setReview(null);}}>{label}</button>)}</div>
    <form onSubmit={interpret}>
      <label>Research question<input disabled={pending} required maxLength={400} value={question} onChange={e => {
        setQuestion(e.target.value);
        setReview(null);
      }} placeholder="How many patients have type 2 diabetes?"/></label>
      <button className="action" disabled={pending || busy}>{pending ? "Interpreting…" : "Interpret locally"}</button>
    </form>
    {review && <div className="translation" aria-live="polite">
      <p>{review.message}</p>
      {review.definition && <>
        <pre>{JSON.stringify(review.definition,null,2)}</pre>
        <button type="button" onClick={() => apply(review.definition)}>Use this definition</button>
      </>}
    </div>}
  </details>;
}
