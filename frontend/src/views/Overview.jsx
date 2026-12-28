import { BookOpen, ArrowRight, ListChecks } from "lucide-react";
import { systems, guidance } from "../data/clinicalReference";
import { motion } from "framer-motion";
import AnimatedNumber, { number } from "../components/AnimatedNumber";
import Pipeline from "../components/Pipeline";
import ClinicalIntelligence from "../components/ClinicalIntelligence";

const rules = {
  medication_mapped_rows: ["RxNorm mapped", "Prescriptions resolved to ingredient names."],
  medication_combination_rows: ["Combination products", "Prescriptions with multiple verified ingredients."],
  medication_unmapped_rows: ["Unmapped medications", "Prescriptions searchable by product code."],
  lab_converted_rows: ["Canonical lab units", "Measurements converted with a reviewed rule."],
  timestamp_rows: [
    "Calendar dates",
    "Keep the source date and discard the time and offset.",
  ],
  metformin_rows: [
    "Metformin mapping",
    "Group matching prescriptions under the generic name metformin.",
  ],
  blank_optional_date_rows: [
    "Optional dates",
    "Keep blank stop and death dates as null.",
  ],
  hba1c_unit_pass_rows: [
    "HbA1c validation",
    "Accept numeric HbA1c results measured in percent.",
  ],
  free_text_values_removed: [
    "Free text removal",
    "Clear nonnumeric values and retain the observation.",
  ],
};

export default function Overview({ stats, research, openResearch, openStudio, load }) {
  if (!stats.tables) return <p className="notice alert">{stats.reason}</p>;
  const raw = Object.values(stats.tables).reduce(
    (n, row) => n + row.input_rows,
    0,
  );
  const duplicates = stats.rejections.reduce(
    (n, row) => (row.reason === "exact_duplicate" ? n + row.row_count : n),
    0,
  );
  const metrics = [
    ["Total patients", stats.tables.patients.accepted_rows],
    ["Raw clinical rows", raw],
    ["Duplicates removed", duplicates],
  ];
  return (
    <>
      <header className="study-intro">
        <div><h1>From source records to research</h1><p>Follow four clinical tables through validation, normalization and privacy controls.</p></div>
        <button className="action" onClick={openStudio}>Open Pipeline Studio</button>
      </header>
      <div className="hero benchmark-band">
        <div className="finding">
          {research.status === "suppressed" ? (
            <div className="alert">
              <h1>Suppressed</h1>
              {research.reason}
            </div>
          ) : (
            <>
              <div className="hero-count">
                <AnimatedNumber value={research.patient_count} />
              </div>
              <div>
                <h2>Benchmark cohort</h2>
                <button className="link" onClick={openResearch}>
                  View research cohort <ArrowRight />
                </button>
              </div>
            </>
          )}
        </div>
        <dl className="metrics">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <dt className="mono">{label}</dt>
              <dd>{number(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Pipeline tables={stats.tables} />
      <section className="ledger">
        <div className="between">
          <h2>
            <ListChecks />
            Normalization ledger
          </h2>
          <span className="mono">Affected rows</span>
        </div>
        <table aria-label="Normalization ledger">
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
      <ClinicalIntelligence load={load} />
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
