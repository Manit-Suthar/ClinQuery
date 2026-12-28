import { useState } from "react";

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
    <form onSubmit={interpret}>
      <label>Research question<input required maxLength={400} value={question} onChange={e => {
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
