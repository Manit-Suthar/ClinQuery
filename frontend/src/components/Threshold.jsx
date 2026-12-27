import { motion, useReducedMotion } from "framer-motion";
import { BookOpen } from "lucide-react";
import { a1c, guidance, noRange } from "../data/clinicalReference";

function boundary(operator, value) {
  if (value == null || !operator)
    return "Choose a comparison and threshold to highlight matching values.";
  if (operator === "=") return "Only exactly " + value + "% is included.";
  const direction = operator.startsWith(">") ? "above" : "below";
  const inclusive = operator.endsWith("=");
  const example =
    direction === "above"
      ? Math.floor(value * 10) + 1
      : Math.ceil(value * 10) - 1;
  return (
    "Exact " +
    value +
    "% " +
    (inclusive ? "included" : "excluded") +
    " · All values " +
    direction +
    " " +
    value +
    "% included (e.g. " +
    example / 10 +
    "%)."
  );
}

export default function Threshold({ query, change }) {
  const reduced = useReducedMotion();
  const {
    lab_code: code,
    lab_unit: unit,
    lab_operator: operator,
    lab_value: value,
  } = query;
  if (!code) return null;
  if (code !== a1c.code || unit !== a1c.unit)
    return (
      <div className="ruler neutral">
        <strong>
          {code} {operator} {value} {unit ?? "Select unit"}
        </strong>
        <p>{noRange}</p>
      </div>
    );

  const min = Math.min(4, Math.floor(value ?? 4));
  const max = Math.max(9, Math.ceil(value ?? 9));
  const percent = (n) => (100 * (n - min)) / (max - min);
  const point = percent(value ?? a1c.bands[1].start);
  const right = operator?.startsWith(">");
  const transition = { duration: reduced ? 0 : 0.25, ease: "easeOut" };
  return (
    <div className="ruler">
      <div className="between">
        <a href={a1c.source} target="_blank" rel="noreferrer">
          <BookOpen /> ADA · Adult HbA1c
        </a>
        <small>{guidance}</small>
      </div>
      <div className="zones">
        {a1c.bands.map((band) => (
          <div key={band.name}>
            {band.name}
            <strong>{band.label}</strong>
          </div>
        ))}
      </div>
      <div className="track">
        <div className="band-track">
          {a1c.bands.map((band, i) => (
            <span
              key={band.name}
              style={{
                width:
                  percent(a1c.bands[i + 1]?.start ?? max) -
                  percent(band.start ?? min) +
                  "%",
              }}
            />
          ))}
        </div>
        {value != null && (
          <>
            {operator && (
              <motion.div
                className="matched"
                initial={false}
                transition={transition}
                animate={{
                  left: (right || operator === "=" ? point : 0) + "%",
                  width:
                    operator === "="
                      ? "0%"
                      : (right ? 100 - point : point) + "%",
                }}
              />
            )}
            <motion.div
              initial={false}
              className={
                "pointer " + (operator?.includes("=") ? "closed" : "open")
              }
              transition={transition}
              animate={{ left: point + "%" }}
            />
          </>
        )}
        <input
          type="range"
          min={min}
          max={max}
          value={value ?? a1c.bands[1].start}
          step="0.1"
          aria-label="HbA1c threshold"
          aria-valuetext={value == null ? "No threshold" : value + "%"}
          onChange={(e) => change(Number(e.target.value))}
        />
      </div>
      <div className="between bounds">
        <span>{min}%</span>
        <strong>
          {operator} {value != null ? value + "%" : "Drag to set"}
        </strong>
        <span>{max}%</span>
      </div>
      <p>{boundary(operator, value)}</p>
    </div>
  );
}
