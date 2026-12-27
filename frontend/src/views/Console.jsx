import { useState } from "react";
import { motion } from "framer-motion";
import Result from "../components/Result";

const official = {
  diagnosis_code: "44054006",
  drug_name: "metformin",
  lab_code: "4548-4",
  lab_unit: "%",
  lab_operator: ">",
  lab_value: 5.7,
  min_age_at_drug: 18,
  require_lab_after_drug: true,
};

function SelectField({
  label,
  value,
  options,
  change,
  disabled = false,
  unit = false,
}) {
  // An empty string is a real unit in the catalog. Keep it distinct from no selection.
  const choices =
    value != null && !options.includes(value) ? [value, ...options] : options;
  return (
    <label>
      {label}
      <span className="select">
        <select
          disabled={disabled}
          value={choices.indexOf(value)}
          onChange={(e) => change(choices[e.target.value])}
        >
          <option value={-1}>{unit ? "Select unit" : "Any"}</option>
          {choices.map((item, i) => (
            <option value={i} key={item}>
              {item || "Unspecified"}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

function parameters(form) {
  const body = { ...form };
  for (const field of ["lab_value", "min_age_at_drug"]) {
    if (body[field] == null || body[field] === "") delete body[field];
    else body[field] = Number(body[field]);
  }
  return body;
}

export default function Console({ codes, load }) {
  const [form, setForm] = useState({ require_lab_after_drug: false });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const unitsFor = (code) =>
    codes.lab_codes.find((l) => l.code === code)?.units || [];
  const units = unitsFor(form.lab_code);

  function change(field, value) {
    setError("");
    setResult(null);
    const next = { ...form, [field]: value };
    if (field === "lab_code") {
      const options = unitsFor(value);
      next.lab_unit = options.length === 1 ? options[0] : undefined;
      delete next.lab_value;
      delete next.lab_operator;
    }
    setForm(next);
  }

  async function run(values) {
    setForm(values);
    setBusy(true);
    setError("");
    setResult(null);
    const body = parameters(values);
    try {
      if ((body.lab_value == null) != (body.lab_operator == null)) {
        setError("Choose both an operator and a lab value for a comparison.");
        return;
      }
      setResult(await load("/query", body));
    } catch (e) {
      setError(
        e.message.includes("lab_unit")
          ? "Choose a lab unit for " +
              values.lab_code +
              " (" +
              units.map((u) => u || "unspecified").join(" or ") +
              ")."
          : e.message,
      );
    } finally {
      setBusy(false);
    }
  }

  function select(label, field, choices, disabled = false) {
    return (
      <SelectField
        label={label}
        value={form[field]}
        options={choices}
        disabled={disabled}
        unit={field === "lab_unit"}
        change={(v) => change(field, v)}
      />
    );
  }

  return (
    <div className="console">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(form);
        }}
      >
        <fieldset disabled={busy}>
          <h2>Query parameters</h2>
          <div className="presets">
            <button type="button" onClick={() => run(official)}>
              Load Official Cohort
            </button>
            <button
              type="button"
              onClick={() => run({ ...official, min_age_at_drug: 150 })}
            >
              Test Small Cohort (&lt; 10)
            </button>
          </div>
          <div className="fields">
            {select(
              "Diagnosis code",
              "diagnosis_code",
              codes.diagnosis_codes.map((r) => r.code),
            )}
            {select(
              "Drug generic name",
              "drug_name",
              codes.drug_names.map((r) => r.generic_name),
            )}
            {select(
              "Lab code",
              "lab_code",
              codes.lab_codes.map((r) => r.code),
            )}
            {select("Lab unit", "lab_unit", units, !form.lab_code)}
            {select(
              "Operator",
              "lab_operator",
              [">", ">=", "<", "<=", "="],
              !form.lab_code,
            )}
            <label>
              Lab value
              <input
                type="number"
                step="any"
                placeholder="Any"
                disabled={!form.lab_code}
                value={form.lab_value ?? ""}
                onChange={(e) => change("lab_value", e.target.value)}
              />
            </label>
            <label>
              Minimum age at drug
              <input
                type="number"
                min="0"
                placeholder="Any"
                value={form.min_age_at_drug ?? ""}
                onChange={(e) => change("min_age_at_drug", e.target.value)}
              />
            </label>
            <button
              type="button"
              className="toggle"
              role="switch"
              aria-checked={form.require_lab_after_drug}
              onClick={() =>
                change("require_lab_after_drug", !form.require_lab_after_drug)
              }
            >
              <span>
                <motion.i
                  animate={{ x: form.require_lab_after_drug ? 16 : 0 }}
                />
              </span>
              Lab must be after first drug date
            </button>
          </div>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          <button className="action">{busy ? "Running…" : "Run query"}</button>
        </fieldset>
        <div className="preview">
          <h3 className="mono">Logical query preview</h3>
          <pre>{JSON.stringify(parameters(form), null, 2)}</pre>
        </div>
      </form>
      <Result busy={busy} result={result} />
    </div>
  );
}
