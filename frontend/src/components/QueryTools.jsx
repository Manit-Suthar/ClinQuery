import { useState, useEffect } from "react";
import { Check, Copy, RotateCcw, History, Lock, CodeXml } from "lucide-react";
import { motion } from "framer-motion";
import { api } from "../api";
import { reference } from "../data/clinicalReference";
import { number } from "./AnimatedNumber";

export function translate(q) {
  const parts = ["Count unique patients"];
  if (q.diagnosis_code) {
    const name = reference.diagnosis_code[q.diagnosis_code]?.name;
    parts.push(
      "with " +
        (name
          ? name + " (" + q.diagnosis_code + ")"
          : "diagnosis " + q.diagnosis_code),
    );
  }
  if (q.diagnosis_codes?.length) {
    parts.push("with " + (q.diagnosis_mode === "all" ? "all" : "any") + " of diagnosis codes " + q.diagnosis_codes.join(", "));
  }
  if (q.drug_name || q.drug_code || q.min_age_at_drug != null || q.require_lab_after_drug) {
    parts.push("who started " + (q.drug_name || (q.drug_code ? "drug " + q.drug_code : "their first medication")));
    if (q.min_age_at_drug != null) parts.push("at age ≥ " + q.min_age_at_drug);
  }
  if (q.lab_code || q.require_lab_after_drug) {
    const lab = reference.lab_code[q.lab_code]?.name;
    parts.push(
      "with " +
        (lab
          ? lab + " (" + q.lab_code + ")"
          : q.lab_code
            ? "lab " + q.lab_code
            : "a lab measurement"),
    );
    if (q.lab_operator || q.lab_value != null) {
      const comparison = {
        ">": "strictly above",
        ">=": "at least",
        "<": "strictly below",
        "<=": "at most",
        "=": "equal to",
      };
      const unit =
        q.lab_unit && q.lab_unit !== "%" ? " " + q.lab_unit : q.lab_unit || "";
      parts.push(
        (comparison[q.lab_operator] || "[choose operator]") +
          " " +
          (q.lab_value ?? "[set value]") +
          unit,
      );
    } else if (q.lab_unit) parts.push("in " + q.lab_unit);
    if (q.lab_code && q.lab_unit === "") parts.push("with no recorded unit");
    if (q.lab_code && q.lab_unit == null) parts.push("(unit pending)");
    parts.push(
      q.require_lab_after_drug
        ? "on a later calendar day than the first drug date"
        : "on any date",
    );
  }
  if (q.max_days_after_drug != null) parts.push("within " + q.max_days_after_drug + " days");
  if (q.min_observations > 1) parts.push("with at least " + q.min_observations + " qualifying observations");
  return parts.join(" ") + ".";
}

function CopyButton({ name, value }) {
  const [state, setState] = useState("");
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(""), 1800);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("Copied");
    } catch {
      setState("Clipboard unavailable");
    }
  }
  return (
    <button type="button" onClick={copy}>
      {state === "Copied" ? (
        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <Check />
        </motion.span>
      ) : (
        <Copy />
      )}
      {state || "Copy " + name}
    </button>
  );
}

function quote(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export function Inspector({ entry }) {
  const json = JSON.stringify(entry.body, null, 2);
  const curl =
    "curl -X POST " +
    quote(api + "/query") +
    " -H 'Content-Type: application/json' --data " +
    quote(JSON.stringify(entry.body));
  return (
    <details className="inspector">
      <summary>
        <CodeXml />
        Inspect API Request &amp; Response
      </summary>
      <div className="between">
        <span className="mono">POST /query</span>
        <CopyButton name="JSON" value={json} />
        <CopyButton name="cURL" value={curl} />
      </div>
      <pre>{json}</pre>
      <div className="mono">Response</div>
      <pre>{JSON.stringify(entry.response, null, 2)}</pre>
    </details>
  );
}

export function QueryLog({ history, clear }) {
  if (!history.length) return null;
  return (
    <section className="query-log">
      <div className="between">
        <h2>
          <History />
          Session query comparison
        </h2>
        <button onClick={clear}>
          <RotateCcw />
          Clear Log
        </button>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Query",
                "Result",
                "Diagnosis",
                "Drug",
                "Min age",
                "Lab code",
                "Threshold",
                "Timing",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.map(({ body: q, response: r, label }, index) => (
              <tr key={index}>
                <td>{label}</td>
                <td>
                  {r.status === "suppressed" ? (
                    <span className="alert">
                      <Lock /> SUPPRESSED
                    </span>
                  ) : r.detail ? (
                    "Invalid"
                  ) : (
                    number(r.patient_count)
                  )}
                </td>
                <td>{q.diagnosis_code || "Any"}</td>
                <td>{q.drug_name || "Any"}</td>
                <td>{q.min_age_at_drug ?? "Any"}</td>
                <td>{q.lab_code || "Any"}</td>
                <td>
                  {q.lab_operator ?? "Any"} {q.lab_value}
                  {q.lab_unit === "" ? " (no unit)" : q.lab_unit}
                </td>
                <td>{q.require_lab_after_drug ? "Later day" : "Any date"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
