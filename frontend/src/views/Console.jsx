import { downloadReceipt } from "../api";
import ResearchInput from "../components/ResearchInput";
import ClinicalCatalog from "../components/ClinicalCatalog";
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

export const official = {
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
          aria-label={label}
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
    else if (field !== "lab_value") body[field] = Number(body[field]);
  }
  if (body.diagnosis_codes)
    body.diagnosis_codes = body.diagnosis_codes
      .map((c) => c.trim())
      .filter(Boolean);
  return body;
}

export default function Console({
  codes,
  load,
  stats,
  research = {},
  history,
  setHistory,
  saved,
  setSaved,
}) {
  const [form, setForm] = useState({});
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState("");
  const [receiptError, setReceiptError] = useState("");
  const [progression, setProgression] = useState(null);
  const labFor = (code) => codes.lab_codes.find((lab) => lab.code === code);
  const unitsFor = (code) => labFor(code)?.units || [];
  const units = unitsFor(form.lab_code);
  const query = parameters(form);

  function resetResult() {
    setEntry(null);
    setError("");
    setReceiptError("");
    setProgression(null);
  }

  async function showProgression() {
    const reviewed = entry;
    try {
      const result = await load("/research/progression", reviewed.body);
      setProgression({ reviewed, result });
    } catch (error) {
      setProgression({ reviewed, error: error.message });
    }
  }

  function change(field, value) {
    setError("");
    setEntry(null);
    const next = { ...form, [field]: value };
    if (field === "diagnosis_code") delete next.diagnosis_codes;
    if (field === "drug_name") delete next.drug_code;
    if (field === "require_lab_after_drug" && !value)
      delete next.max_days_after_drug;
    if (field === "lab_code") {
      if (!value) delete next.min_observations;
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
    function log(response, runId) {
      const record = { body, response, label, runId };
      setEntry(record);
      setHistory((previous) => [record, ...previous].slice(0, 5));
    }
    try {
      if (
        body.lab_code &&
        labFor(body.lab_code)?.mixed_units &&
        body.lab_unit == null
      ) {
        setError("Select a lab unit for this measurement.");
        return;
      }
      if ((body.lab_value == null) != (body.lab_operator == null)) {
        setError("Choose both an operator and a lab value for a comparison.");
        return;
      }
      if (body.require_lab_after_drug && !(body.drug_code || body.drug_name)) {
        setError("Select a medication before using later-day timing.");
        return;
      }
      const data = await load("/query", body);
      if (stats.run_id && data.runId !== stats.run_id) {
        setError("Dataset changed. Refresh before continuing.");
        return;
      }
      if (data.status === "suppressed") {
        log(
          { status: "suppressed", patient_count: null, reason: data.reason },
          data.runId,
        );
      } else if (
        Number.isInteger(data.patient_count) &&
        data.patient_count >= 10
      ) {
        log(
          { patient_count: data.patient_count, lab_unit: data.lab_unit },
          data.runId,
        );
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
      <header className="study-intro">
        <div>
          <h1>Research Explorer</h1>
          <p>
            Ask a question or build one with filters. Review the criteria before
            counting patients.
          </p>
        </div>
        <div className="actions">
          <button
            className="secondary"
            aria-pressed={!manual}
            disabled={busy}
            onClick={() => {
              if (manual) resetResult();
              setManual(false);
            }}
          >
            Ask a question
          </button>
          <button
            className="secondary"
            aria-pressed={manual}
            disabled={busy}
            onClick={() => {
              if (!manual) resetResult();
              setManual(true);
            }}
          >
            Build a question manually
          </button>
        </div>
      </header>
      <div hidden={manual}>
        <ResearchInput
          stats={stats}
          run={run}
          entry={entry}
          error={error}
          reset={resetResult}
          busy={busy}
          load={load}
          apply={(definition) => {
            setForm(definition);
            setEntry(null);
            setError("");
            setManual(true);
          }}
        />
      </div>
      {manual && (
        <>
          <div className="between">
            <p>
              Choose a diagnosis, medication or test. Age refers to the first
              matching prescription. Leave filters blank for all patients.
            </p>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                setForm({});
                setEntry(null);
                setError("");
              }}
            >
              Clear filters
            </button>
          </div>
          <ClinicalCatalog
            busy={busy}
            load={load}
            apply={(item) => {
              if (item.system === "Ingredient")
                change("drug_name", item.ingredient);
              else if (item.system === "RxNorm") {
                setForm({
                  ...form,
                  drug_code: item.code,
                  drug_name: undefined,
                });
                setEntry(null);
                setError("");
              } else
                change(
                  item.system === "SNOMED CT" ? "diagnosis_code" : "lab_code",
                  item.code,
                );
            }}
          />
          <details className="guide">
            <summary>Saved session definitions</summary>
            <button
              onClick={() => setSaved([...saved.slice(-9), parameters(form)])}
            >
              Save current definition
            </button>
            {saved.map((definition, index) => (
              <button
                key={index}
                disabled={busy}
                onClick={() => {
                  setForm(definition);
                  setEntry(null);
                  setError("");
                }}
              >
                Load definition {index + 1}
              </button>
            ))}
          </details>
          <details className="guide">
            <summary>Run example studies</summary>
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
          </details>
          <div className="console">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(form);
              }}
            >
              <fieldset disabled={busy}>
                <div className="between builder-heading">
                  <h2>
                    <SlidersHorizontal /> Study criteria
                  </h2>
                  <button className="action">
                    <Play />
                    {busy ? "Running…" : "Run query"}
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
                      placeholder="e.g. 5.7"
                      disabled={!form.lab_code}
                      value={form.lab_value ?? ""}
                      onChange={(e) => change("lab_value", e.target.value)}
                    />
                  </label>
                  <Threshold
                    query={query}
                    change={(v) => change("lab_value", v)}
                  />
                  <label>
                    Minimum age at drug
                    <input
                      type="number"
                      min="0"
                      placeholder="e.g. 18"
                      value={form.min_age_at_drug ?? ""}
                      onChange={(e) =>
                        change("min_age_at_drug", e.target.value)
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="toggle"
                    role="switch"
                    aria-checked={Boolean(form.require_lab_after_drug)}
                    onClick={() =>
                      change(
                        "require_lab_after_drug",
                        !form.require_lab_after_drug,
                      )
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

                <details className="advanced-filters">
                  <summary>Advanced filters</summary>
                  <p>
                    Combine diagnoses, choose a product, or narrow timing and
                    observation counts.
                  </p>
                  <div className="fields">
                    <label>
                      Diagnosis codes (advanced)
                      <input
                        value={form.diagnosis_codes?.join(",") || ""}
                        onChange={(e) => {
                          setForm({
                            ...form,
                            diagnosis_code: undefined,
                            diagnosis_codes: e.target.value.split(","),
                          });
                          setEntry(null);
                        }}
                      />
                    </label>
                    {select(
                      "Diagnosis matching",
                      "diagnosis_mode",
                      ["any", "all"],
                      !form.diagnosis_codes?.length,
                    )}
                    <label>
                      Drug product code
                      <input
                        value={form.drug_code || ""}
                        onChange={(e) => {
                          setForm({
                            ...form,
                            drug_code: e.target.value || undefined,
                            drug_name: undefined,
                          });
                          setEntry(null);
                        }}
                      />
                    </label>
                    <label>
                      Maximum days after first drug
                      <input
                        type="number"
                        min="1"
                        max="36500"
                        placeholder="e.g. 90 days"
                        disabled={!form.require_lab_after_drug}
                        value={form.max_days_after_drug ?? ""}
                        onChange={(e) =>
                          change(
                            "max_days_after_drug",
                            e.target.value ? Number(e.target.value) : undefined,
                          )
                        }
                      />
                    </label>
                    <label>
                      Minimum observations
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        placeholder="1 by default"
                        disabled={!form.lab_code}
                        value={form.min_observations ?? ""}
                        onChange={(e) =>
                          change(
                            "min_observations",
                            e.target.value ? Number(e.target.value) : undefined,
                          )
                        }
                      />
                    </label>
                  </div>
                </details>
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
          {entry && !entry.response.detail && (
            <section className="receipt-strip">
              <div>
                <h3>Research receipt</h3>
                <p>
                  Dataset version <code>{entry.runId?.slice(0, 8)}</code> ·
                  Includes criteria and permitted result.
                </p>
              </div>
              <button
                className="action"
                onClick={() => {
                  setReceiptError("");
                  downloadReceipt(load, entry).catch((e) =>
                    setReceiptError(e.message),
                  );
                }}
              >
                Recompute and download receipt
              </button>
            </section>
          )}
          {entry?.response.patient_count >= 10 && (
            <>
              <button className="action" onClick={showProgression}>
                Show cohort progression
              </button>
              {progression?.reviewed === entry && (
                <div className="translation">
                  {progression.error && <p role="alert">{progression.error}</p>}
                  {progression.result?.stages?.map((stage) => (
                    <p key={stage.stage}>
                      {stage.stage} ·{" "}
                      {stage.patient_count?.toLocaleString() ?? "Withheld"}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
          {entry && receiptError && <p role="alert">{receiptError}</p>}
          {history.length > 0 && (
            <details>
              <summary>Session query comparison</summary>
              <QueryLog history={history} clear={() => setHistory([])} />
            </details>
          )}
        </>
      )}
    </>
  );
}
