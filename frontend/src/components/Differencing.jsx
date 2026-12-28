import { Split, Unlock, EyeOff, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import AnimatedNumber from "./AnimatedNumber";

function Dots({ total, subset, step }) {
  const cols = Math.ceil(Math.sqrt(total));
  const rows = Math.ceil(total / cols);
  return (
    <svg
      className="dots blueprint"
      viewBox={`0 0 ${cols * 48} ${rows * 48}`}
      aria-hidden="true"
    >
      {Array.from({ length: total }, (_, i) => {
        const common = i < subset;
        const isolated = step === 2 && !common;
        const x = ((i % cols) + 0.5) * 48;
        const y = (Math.floor(i / cols) + 0.5) * 48;
        return (
          <motion.circle
            key={i}
            className={isolated ? "pulse" : ""}
            initial={{ r: 0, cx: x, cy: y }}
            animate={{
              cx: isolated
                ? cols * 24 + (i - subset - (total - subset - 1) / 2) * 48
                : x,
              cy: isolated ? rows * 24 : y,
              r: isolated ? 17 : step === 1 && !common ? 7 : 13,
              opacity:
                step === 2 && common ? 0 : step === 1 && !common ? 0.18 : 1,
            }}
            fill={isolated ? "var(--rust)" : "var(--forest)"}
          />
        );
      })}
    </svg>
  );
}

export default function Differencing({ demo }) {
  const reduced = useReducedMotion();
  const [mode, setMode] = useState("minimum");
  const [step, setStep] = useState(0);
  const { query_a: a, query_b: b, difference, defenses, explanation } = demo;

  return (
    <section className="difference">
      <div className="between">
        <h2>
          <ShieldAlert />
          Differencing attack
        </h2>
        <span className="mono alert">Fictional mini-dataset</span>
      </div>
      <div className="steps">
        {[
          ["minimum", "Minimum count only"],
          ["bucket", "Bucketed counts"],
          ["overlap", "Overlap restriction"],
        ].map(([option,label])=><button key={option} aria-pressed={mode===option}
          onClick={()=>setMode(option)}>{label}</button>)}
      </div>
      {mode === "bucket" && <div className="translation">
        <p>Rounding to the nearest five displays 10 for Query A and 10 for Query B. The displayed difference is zero. Both exact totals are withheld in this fictional policy. Repeated releases near bucket boundaries can still leak information.</p>
      </div>}
      {mode === "overlap" && <div className="translation">
        <p>After Query A, the experimental overlap controller withholds Query B because its overlap leaves a group below ten. This blocks this subtraction but denies a potentially useful result. A real deployment would need reliable query histories and controls across sessions and researchers.</p>
      </div>}
      {mode === "minimum" && <>
      <div className="steps">
        {["Step 1: Query A", "Step 2: Query B", "Step 3: Subtract A − B"].map(
          (label, i) => (
            <button
              key={label}
              aria-pressed={step === i}
              onClick={() => setStep(i)}
            >
              {i === 2 ? <Split /> : i === 1 ? <EyeOff /> : <Unlock />}
              {label}
            </button>
          ),
        )}
      </div>
      <div className="simulation">
        <Dots total={a.count} subset={b.count} step={step} />
        <motion.div
          key={step}
          aria-live="polite"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.34 }}
        >
          {step === 2 ? (
            <>
              <div className="display equation">
                {a.count} − {b.count} ={" "}
                <span className="alert">
                  <AnimatedNumber value={difference} />
                </span>
              </div>
              <p>{explanation}</p>
            </>
          ) : (
            <>
              <div className="mono">
                Query {step === 0 ? "A" : "B"} · Allowed
              </div>
              <div className="display">
                <AnimatedNumber value={step === 0 ? a.count : b.count} />
              </div>
              <p>{step === 0 ? a.label : b.label}</p>
            </>
          )}
        </motion.div>
      </div>
      </>}
      <h3 className="mono">Potential defenses</h3>
      <div className="defenses">
        {defenses.map((d) => (
          <p key={d}>{d}</p>
        ))}
      </div>
    </section>
  );
}
