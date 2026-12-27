import {
  Database,
  Filter,
  ShieldCheck,
  FileX2,
  GitMerge,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { number } from "./AnimatedNumber";

const strands = Array.from({ length: 13 }, (_, i) => (i - 6) / 6);
const sources = [30, 90, 150, 210];

// Each source is a bundle of parallel strokes. Width identifies a lane, not row volume.
function lane(index, offset) {
  const start = sources[index];
  const gate = 100 + (index - 1.5) * 15;
  const end = 70 + (index - 1.5) * 3;
  const curve = offset * 38;
  return [
    "M 0",
    start + offset * 2,
    "C 145",
    start + curve,
    "240",
    gate - curve,
    "400",
    gate + offset * 4,
    "C 560",
    gate - curve * 0.32,
    "620",
    end + curve * 0.8 + (index - 1.5) * 29,
    "800",
    end + offset,
  ].join(" ");
}

function branch(index, offset) {
  const gate = 100 + (index - 1.5) * 15;
  return [
    "M 400",
    gate,
    "C 570",
    gate + offset * 22,
    "570",
    190 - offset * 30,
    "800",
    190 + offset * 5,
  ].join(" ");
}

export default function Pipeline({ tables }) {
  const reduced = useReducedMotion();
  const entries = Object.entries(tables);
  const [selected, setSelected] = useState(null);
  const total = (field) =>
    entries.reduce((sum, [, row]) => sum + row[field], 0);
  const all = {
    input_rows: total("input_rows"),
    accepted_rows: total("accepted_rows"),
    rejected_rows: total("rejected_rows"),
  };
  const current = tables[selected] || all;
  const share = all.input_rows ? current.input_rows / all.input_rows : 0;
  const stroke = {
    initial: reduced ? false : { pathLength: 0 },
    animate: { pathLength: 1 },
    transition: { duration: 0.62, ease: "easeOut" },
  };

  return (
    <section className="pipeline">
      <div className="between">
        <h2>
          <GitMerge />
          Pipeline flow
        </h2>
        <button
          className="mono reset"
          disabled={!selected}
          onClick={() => setSelected(null)}
        >
          {selected ? (
            <>
              <RotateCcw />
              Show all tables
            </>
          ) : (
            "Select a source to inspect"
          )}
        </button>
      </div>
      <div className="flow-head mono">
        <span>
          <Database />
          Raw CSVs
        </span>
        <span>
          <Filter />
          Cleaning rules
        </span>
        <span>
          <ShieldCheck />
          Clean store
        </span>
      </div>
      <div className="flow">
        <div className="sources">
          {entries.map(([name]) => (
            <button
              key={name}
              aria-pressed={selected === name}
              onMouseEnter={() => setSelected(name)}
              onFocus={() => setSelected(name)}
              onClick={() => setSelected(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <svg
          className="streams blueprint"
          viewBox="0 0 800 240"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M400 0V240"
            stroke="var(--secondary)"
            strokeDasharray="2 5"
          />
          <path
            d="M392 4V0H408V4 M392 236V240H408V236"
            stroke="var(--secondary)"
          />
          {entries.map(([name, row], index) => (
            <motion.g
              key={name}
              stroke="var(--forest)"
              animate={{ opacity: !selected || name === selected ? 1 : 0.16 }}
            >
              {row.accepted_rows > 0 &&
                strands.map((o) => (
                  <motion.path
                    key={o}
                    {...stroke}
                    d={lane(index, o)}
                    strokeWidth={0.92}
                    strokeOpacity={0.86 - Math.abs(o) * 0.36}
                  />
                ))}
              {row.rejected_rows > 0 &&
                strands.map((o) => (
                  <motion.path
                    key={"reject" + o}
                    {...stroke}
                    d={branch(index, o)}
                    stroke="var(--rust)"
                    strokeWidth={0.9}
                    strokeOpacity={0.8 - Math.abs(o) * 0.32}
                  />
                ))}
              <path
                d={lane(index, 0)}
                stroke="transparent"
                strokeWidth="26"
                pointerEvents="stroke"
                onMouseEnter={() => setSelected(name)}
                onClick={() => setSelected(name)}
              />
            </motion.g>
          ))}
        </svg>
        <div className="sinks">
          <div>
            Accepted<strong>{number(all.accepted_rows)}</strong>
          </div>
          <div className="alert">
            <FileX2 /> Rejected<strong>{number(all.rejected_rows)}</strong>
          </div>
        </div>
      </div>
      <div className="readout mono" aria-live="polite">
        <b>{selected || "All tables"}</b>
        <div className="share">
          Raw share <b>{(share * 100).toFixed(2)}%</b>
          <div className="gauge">
            <motion.div animate={{ scaleX: share }} />
          </div>
        </div>
        <span>
          Input <b>{number(current.input_rows)}</b>
        </span>
        <span>
          Accepted <b>{number(current.accepted_rows)}</b>
        </span>
        <span className="alert">
          Rejected <b>{number(current.rejected_rows)}</b>
        </span>
      </div>
    </section>
  );
}
