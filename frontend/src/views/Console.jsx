import { useState } from "react";
import { motion } from "framer-motion";
import {
  Play,
  CalendarClock,
  SlidersHorizontal,
  Lock,
  Filter,
  Equal,
  TrendingUp,
} from "lucide-react";
import { reference } from "../data/clinicalReference";
import Threshold from "../components/Threshold";
import { QueryLog } from "../components/QueryTools";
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

const presets = [
  ["Official Cohort", Filter, official],
  ["Boundary: >= 5.7%", Equal, { ...official, lab_operator: ">=" }],
  [
    "Timing: Any Date",
    CalendarClock,
    { ...official, require_lab_after_drug: false },
  ],
  ["High Cutoff: > 6.5%", TrendingUp, { ...official, lab_value: 6.5 }],
  ["Privacy Block (< 10)", Lock, { ...official, min_age_at_drug: 150 }],
];

function SelectField({
  field,
  label,
  value,
  options,
  change,
  disabled = false,
  unit = false,
}) {
  // An empty string is a real unit in the catalog. Keep it distinct from no selection.
  const info = reference[field]?.[value];
  const choices =
    value != null && !options.includes(value) ? [value, ...options] : options;
  return (
    <label>
      {label}
      <span className="select">
        <select
          aria-field={field}
          label={label}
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
      {info && (
        <small className="code-note" title={info.description}>
          {info.system} · {info.name}
        </small>
      )}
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

export default function Console({
  codes,
  load,
  stats,
  research,
  history,
  setHistory,
}) {
  const [form, setForm] = useState(() => {
    const available =
      codes.diagnosis_codes.some((r) => r.code === official.diagnosis_code) &&
      codes.drug_names.some((r) => r.generic_name === official.drug_name) &&
      codes.lab_codes.some(
        (r) =>
          r.code === official.lab_code && r.units.includes(official.lab_unit),
      );
    return available ? official : { require_lab_after_drug: false };
  });
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState("");
  const labFor = (code) => codes.lab_codes.find((lab) => lab.code === code);
  const unitsFor = (code) => labFor(code)?.units || [];
  const units = unitsFor(form.lab_code);
  const query = parameters(form);

  function change(field, value) {
    setError("");
    setEntry(null);
    const next = { ...form, [field]: value };
    if (field === "lab_code") {
      const options = unitsFor(value);
      next.lab_unit =
        options.length === 1 && !labFor(value)?.mixed_units
          ? options[0]
          : undefined;
      delete next.lab_value;
      delete next.lab_operator;
    }
    setForm(next);
  }

  async function run(values, label = "Custom") {
    setForm(values);
    setBusy(true);
    setError("");
    setEntry(null);
    const body = parameters(values);
    function log(response) {
      const record = { body, response, label };
      setEntry(record);
      setHistory((previous) => [record, ...previous].slice(0, 5));
    }
    try {
      if ((body.lab_value == null) != (body.lab_operator == null)) {
        setError("Choose both an operator and a lab value for a comparison.");
        return;
      }
      const data = await load("/query", body);
      if (data.status === "suppressed") {
        log({ status: "suppressed", patient_count: null, reason: data.reason });
      } else if (
        Number.isInteger(data.patient_count) &&
        data.patient_count >= 10
      ) {
        log({ patient_count: data.patient_count, lab_unit: data.lab_unit });
      } else {
        setError("The API did not return a releasable count.");
      }
    } catch (e) {
      if (e.status === 400 || e.status === 422) log({ detail: e.message });
      setError(
        e.message.includes("lab_unit")
          ? "Choose a lab unit for " +
              values.lab_code +
              " (" +
              (unitsFor(values.lab_code)
                .map((u) => u || "unspecified")
                .join(" or ") || "no unit choices available in the catalog") +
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
        field={field}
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
    <>
      <div className="presets">
        {presets.map(([label, Icon, values]) => (
          <button
            key={label}
            disabled={busy}
            aria-pressed={entry?.label === label}
            onClick={() => run(values, label)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="console">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(form);
          }}
        >
          <fieldset disabled={busy}>
            <h2>
              <SlidersHorizontal />
              Query parameters
            </h2>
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
              <Threshold query={query} change={(v) => change("lab_value", v)} />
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

            <button className="action">
              <Play />
              {busy ? "Running…" : "Run query"}
            </button>
          </fieldset>
          <details className="preview">
            <summary className="mono">Logical query preview</summary>
            <pre>{JSON.stringify(query, null, 2)}</pre>
          </details>
        </form>
        <Result
          busy={busy}
          entry={entry}
          query={query}
          stats={stats}
          research={research}
          error={error}
        />
      </div>
      <QueryLog history={history} clear={() => setHistory([])} />
    </>
  );
}
