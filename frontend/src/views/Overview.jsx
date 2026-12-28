import { BookOpen, ListChecks } from "lucide-react";
import { systems, guidance } from "../data/clinicalReference";
import { motion } from "framer-motion";
import { number } from "../components/AnimatedNumber";
import Pipeline from "../components/Pipeline";
import ClinicalIntelligence from "../components/ClinicalIntelligence";

const rules = {
  medication_mapped_rows: [
    "Drug ingredients",
    "Prescriptions resolved to ingredient names.",
  ],
  medication_combination_rows: [
    "Combination products",
    "Prescriptions with multiple verified ingredients.",
  ],
  medication_unmapped_rows: [
    "Unmapped medications",
    "Prescriptions searchable by product code.",
  ],
  lab_converted_rows: [
    "Compatible lab units",
    "Convert globulin g/dL to g/L for consistent comparison.",
  ],
  timestamp_rows: [
    "Calendar dates",
    "Keep the written day so event order never depends on timezone.",
  ],
  metformin_rows: [
    "Metformin mapping",
    "Group matching prescriptions under the generic name metformin.",
  ],
  blank_optional_date_rows: [
    "Optional dates",
    "Retain the record without guessing missing end dates.",
  ],
  hba1c_unit_pass_rows: [
    "HbA1c validation",
    "Retain numeric percentages for consistent comparisons.",
  ],
  free_text_values_removed: [
    "Free text removal",
    "Remove identifying text while retaining the observation.",
  ],
};

export default function Overview({ stats, go, load }) {
  if (!stats.tables) return <p className="notice alert">{stats.reason}</p>;
  const raw = Object.values(stats.tables).reduce(
    (n, row) => n + row.input_rows,
    0,
  );
  const duplicates = stats.rejections.reduce(
    (n, row) => (row.reason === "exact_duplicate" ? n + row.row_count : n),
    0,
  );
  const accepted = Object.values(stats.tables).reduce(
    (n, row) => n + row.accepted_rows,
    0,
  );
  const descriptions = [
    "Patient history",
    "Diagnoses",
    "Prescriptions",
    "Lab measurements",
  ];
  return (
    <>
      <header className="study-intro">
        <div>
          <h1>Data Quality</h1>
          <p>
            Check what changed before you begin research. A protected patient ID
            links the four files.
          </p>
        </div>
        <button className="action" onClick={() => go(3)}>
          Open challenge benchmark
        </button>
      </header>
      <p>
        Dataset version <code>{stats.run_id.slice(0, 8)}</code> · Date
        protection {stats.dates_shifted ? "on" : "off"} ·{" "}
        {stats.duration_seconds != null
          ? stats.duration_seconds + " seconds to process"
          : "Duration unavailable for this earlier run"}
      </p>
      <div className="actions jump">
        <button
          className="secondary"
          onClick={() => document.getElementById("cleaning").scrollIntoView()}
        >
          Data cleaning report ↓
        </button>
        <button
          className="secondary"
          onClick={() =>
            document.getElementById("intelligence").scrollIntoView()
          }
        >
          Clinical Data Quality Intelligence ↓
        </button>
      </div>
      <div className="totals">
        {[
          ["Patients", number(stats.tables.patients.accepted_rows)],
          ["Source records", number(raw)],
          ["Accepted", number(accepted)],
          ["Rejected", number(raw - accepted)],
          ["Retention", ((100 * accepted) / raw).toFixed(2) + "%"],
        ].map(([label, count]) => (
          <div key={label}>
            {label}
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <div className="scroll">
        <table className="source-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Read</th>
              <th>Accepted</th>
              <th>Rejected</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(stats.tables).map(([name, r], i) => (
              <tr key={name}>
                <th>
                  {descriptions[i]} <small>{name}.csv</small>
                </th>
                <td>{number(r.input_rows)}</td>
                <td>{number(r.accepted_rows)}</td>
                <td>{number(r.rejected_rows)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Removed {number(duplicates)} exact duplicates to prevent double
        counting. Unknown patient references cannot be linked safely. Invalid
        dates and invalid HbA1c measurements could change eligibility.
      </p>
      {stats.rejections.map((r) => (
        <p key={r.source_file + r.reason}>
          {r.source_file} · {r.reason.replaceAll("_", " ")} ·{" "}
          {number(r.row_count)} rejected
        </p>
      ))}
      <details className="guide">
        <summary>Explore record flow</summary>
        <Pipeline tables={stats.tables} />
      </details>
      <section className="ledger" id="cleaning">
        <div className="between">
          <h2>
            <ListChecks />
            Data cleaning report
          </h2>
          <span className="mono">Affected rows</span>
        </div>
        <table aria-label="Data cleaning report">
          <tbody>
            {Object.entries(stats.normalization_stats).map(([key, count]) => {
              const [title, description] = rules[key] || [
                key.replaceAll("_", " "),
                "Reported by the pipeline.",
              ];
              return (
                <tr key={key}>
                  <th scope="row">{title}</th>
                  <td>{description}</td>
                  <td>
                    <div className="gauge">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        whileInView={{ scaleX: raw ? count / raw : 0 }}
                        viewport={{ once: true }}
                      />
                    </div>
                  </td>
                  <td>{number(count)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p>
        Names, addresses and source IDs are excluded from every retained record.
        Unverified drug ingredients stay searchable by product code. The
        supplied sample has four tests with separate units. Three enzyme tests
        lack verified equivalence and indexed clearance differs from absolute
        clearance.
      </p>
      <div id="intelligence">
        <ClinicalIntelligence load={load} version={stats.run_id} />
      </div>
      <section className="guide">
        <div className="between">
          <h2>
            <BookOpen />
            Clinical code standards
          </h2>
          <small>{guidance}</small>
        </div>
        <div className="triptych">
          {systems.map(([name, detail, url]) => (
            <div key={name}>
              <a className="mono" href={url} target="_blank" rel="noreferrer">
                {name}
              </a>
              <p>{detail}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
