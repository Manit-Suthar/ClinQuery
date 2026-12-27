import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  LayoutDashboard,
  Microscope,
  SlidersHorizontal,
  ShieldCheck,
  Users,
  Database,
  CopyMinus,
  UserRoundCheck,
  CalendarDays,
  ArrowRight,
  LockKeyhole,
  Play,
  CheckCircle2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import "@fontsource-variable/inter";
import "./style.css";

const api = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const offline =
  "Can’t reach the API. Start FastAPI with .venv/bin/python -m uvicorn src.api:app";
async function request(path, body) {
  const response = await fetch(
    api + path,
    body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  ).catch(() => {
    throw Error(offline);
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.detail || "Request failed");
  return data;
}
const number = (n) => n.toLocaleString("en-US");
const tabs = [
  ["Overview", LayoutDashboard, "Overview & Data Quality"],
  ["Research Question", Microscope, "Official Research Question"],
  ["Query Builder", SlidersHorizontal, "Safe Query Builder"],
  ["Privacy Lab", ShieldCheck, "Privacy & Attack Lab"],
];
const rules = {
  timestamp_rows: [
    "Calendar dates",
    "Keep the date as recorded, without timezone conversion.",
  ],
  metformin_rows: [
    "Metformin mapping",
    "Group matching prescriptions under one generic name.",
  ],
  blank_optional_date_rows: [
    "Optional dates",
    "Keep blank stop and death dates as null.",
  ],
  hba1c_unit_pass_rows: [
    "HbA1c validation",
    "Accept numeric HbA1c measurements in percent.",
  ],
  free_text_values_removed: [
    "Free text removal",
    "Clear nonnumeric values while retaining observations.",
  ],
};
const series = [
  ["Input", "#335fba"],
  ["Accepted", "#099b90"],
  ["Rejected", "#f39b52"],
];
function Overview({ stats, research }) {
  const rows = Object.entries(stats.tables).map(([name, t]) => ({
    name: name[0].toUpperCase() + name.slice(1),
    Input: t.input_rows,
    Accepted: t.accepted_rows,
    Rejected: t.rejected_rows,
  }));
  const cards = [
    ["Total Patients", stats.tables.patients.accepted_rows, Users, "blue"],
    [
      "Raw Clinical Rows",
      rows.reduce((sum, t) => sum + t.Input, 0),
      Database,
      "purple",
    ],
    [
      "Duplicates Removed",
      stats.rejections.reduce(
        (sum, r) => sum + (r.reason === "exact_duplicate" ? r.row_count : 0),
        0,
      ),
      CopyMinus,
      "orange",
    ],
    ["Qualifying Patients", research.patient_count, UserRoundCheck, "green"],
  ];
  return (
    <>
      <div className="cards">
        {cards.map(([label, value, Icon, color]) => (
          <article key={label} className={"metric " + color}>
            <span className="icon">
              <Icon />
            </span>
            <div>
              {label}
              <strong>{value == null ? "Suppressed" : number(value)}</strong>
            </div>
          </article>
        ))}
      </div>
      <article>
        <div className="line">
          <div>
            <h2>Row counts by table</h2>
            <small>Log scale · Hover for exact counts</small>
          </div>
          <div className="legend">
            {series.map(([name, color]) => (
              <span key={name}>
                <i style={{ background: color }} />
                {name}
              </span>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart
            data={rows}
            margin={{ top: 20, right: 12, left: 0, bottom: 0 }}
            barGap={4}
          >
            <CartesianGrid
              vertical={false}
              strokeDasharray="4 4"
              stroke="#dde4ec"
            />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tickMargin={10}
              interval={0}
            />
            <YAxis
              scale="symlog"
              domain={[0, "auto"]}
              ticks={[0, 100, 1000, 10000, 100000, 1000000]}
              tickFormatter={(n) =>
                Intl.NumberFormat("en", { notation: "compact" }).format(n)
              }
              axisLine={false}
              tickLine={false}
            />
            <Tooltip formatter={number} cursor={{ fill: "#f3f7fa" }} />
            {series.map(([key, color]) => (
              <Bar
                key={key}
                dataKey={key}
                fill={color}
                radius={[4, 4, 0, 0]}
                maxBarSize={42}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </article>
      <article className="table">
        <h2>Cleaning &amp; normalization rules</h2>
        <table>
          <thead>
            <tr>
              <th>Rule</th>
              <th>How it works</th>
              <th>Affected rows</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(stats.normalization_stats).map(([k, n]) => (
              <tr key={k}>
                <td>{rules[k]?.[0] || k}</td>
                <td>{rules[k]?.[1]}</td>
                <td>{number(n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </>
  );
}
function Research({ research }) {
  const funnel = research.funnel;
  return (
    <>
      <article className="question">
        How many patients aged 18 or over when they started metformin, with type
        2 diabetes, had at least one HbA1c above 5.7% after their first
        metformin date?
      </article>
      {!funnel ? (
        <Result data={research} />
      ) : (
        <article>
          <h2>Cohort funnel</h2>
          {Object.entries({
            diagnosed: "Type 2 diabetes (44054006)",
            first_rx: "Started metformin",
            adults: "Age ≥ 18 at first start",
            qualified: "Later HbA1c > 5.7%",
          }).map(([key, label]) => (
            <div className="stage" key={key}>
              <div className="line">
                {label}
                <b>{number(funnel[key])}</b>
              </div>
              <div className="track">
                <div
                  style={{
                    width: (100 * funnel[key]) / funnel.diagnosed + "%",
                  }}
                />
              </div>
            </div>
          ))}
          <p>
            Using dates as written avoids moving events across midnight during
            timezone conversion. A same-day test fails the later-day rule.
            Exactly 5.7% fails the strict threshold.
          </p>
        </article>
      )}
    </>
  );
}
function Result({ data }) {
  if (!data) return null;
  return data.status === "suppressed" ? (
    <article className="warning" role="status">
      <h2>
        <LockKeyhole /> Privacy Shield · Suppressed
      </h2>
      {data.reason}
    </article>
  ) : (
    <article className="success" role="status">
      Aggregate Count<strong>{number(data.patient_count)} patients</strong>
    </article>
  );
}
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
function Builder({ codes }) {
  const [form, setForm] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const units = (code) =>
    codes.lab_codes.find((l) => l.code === code)?.units || [];
  function change(key, value) {
    const next = { ...form, [key]: value };
    if (key === "lab_code") {
      const list = units(value);
      next.lab_unit = list.length === 1 ? list[0] : undefined;
      if (!value) {
        delete next.lab_operator;
        delete next.lab_value;
      }
    }
    setForm(next);
    setResult(null);
    setError("");
  }
  async function run(values) {
    setForm(values);
    setBusy(true);
    setResult(null);
    setError("");
    const body = Object.fromEntries(
      Object.entries(values).filter(
        ([key, v]) => v !== "" || key === "lab_unit",
      ),
    );
    try {
      setResult(await request("/query", body));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function select(label, key, options, disabled = false) {
    return (
      <label>
        {label}
        <select
          disabled={disabled}
          value={form[key] ?? ""}
          onChange={(e) => change(key, e.target.value)}
        >
          <option value="">Any</option>
          {options.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <>
      <article>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(form);
          }}
        >
          <fieldset disabled={busy}>
            <div className="actions">
              <button type="button" onClick={() => run(official)}>
                Official Diabetes + Metformin Cohort
              </button>
              <button
                type="button"
                onClick={() => run({ ...official, min_age_at_drug: 150 })}
              >
                Test Tiny Cohort (&lt; 10 Blocked)
              </button>
            </div>
            <div className="inputs">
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
              <label>
                Unit
                <select
                  disabled={!form.lab_code}
                  value={form.lab_unit ?? "__auto"}
                  onChange={(e) => change("lab_unit", e.target.value)}
                >
                  <option disabled value="__auto">
                    Select unit
                  </option>
                  {units(form.lab_code).map((u) => (
                    <option key={u} value={u}>
                      {u || "Unspecified"}
                    </option>
                  ))}
                </select>
              </label>
              {select(
                "Operator",
                "lab_operator",
                [">", ">=", "<", "<=", "="],
                !form.lab_code,
              )}
              <label>
                Value
                <input
                  type="number"
                  step="any"
                  disabled={!form.lab_code}
                  value={form.lab_value ?? ""}
                  onChange={(e) => change("lab_value", e.target.value)}
                />
              </label>
              <label>
                Min age at drug
                <input
                  type="number"
                  min="0"
                  value={form.min_age_at_drug ?? ""}
                  onChange={(e) => change("min_age_at_drug", e.target.value)}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!form.require_lab_after_drug}
                  onChange={(e) =>
                    change("require_lab_after_drug", e.target.checked)
                  }
                />{" "}
                Lab must be after first drug date
              </label>
            </div>
            <button className="primary">
              {busy ? "Counting…" : "Run query"} <ArrowRight />
            </button>
          </fieldset>
        </form>
      </article>
      {error && <article role="alert">{error}</article>}
      <Result data={result} />
    </>
  );
}
function Privacy() {
  const [checks, setChecks] = useState(null);
  const [demo, setDemo] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(path, save) {
    setBusy(true);
    setError("");
    try {
      save(await request("/demo/" + path));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load("differencing-attack", setDemo);
  }, []);
  return (
    <>
      <article>
        <div className="line">
          <h2>Synthetic data checks</h2>
          <button
            className="primary"
            disabled={busy}
            onClick={() => load("bad-inputs", setChecks)}
          >
            <Play />
            {busy ? "Running…" : "Run Bad-Input Tests"}
          </button>
        </div>
        {checks?.tests.map((t) => (
          <div className="line test" key={t.name}>
            <div>
              <b>{t.injected}</b>
              <p>{t.handled}</p>
            </div>
            <span className="badge">{t.status.toUpperCase()}</span>
          </div>
        ))}
        {checks?.pii_leak_detected === false && (
          <p>
            <CheckCircle2 /> Zero PII markers detected
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </article>
      {demo && (
        <article>
          <div className="line">
            <h2>Differencing-Attack Simulator</h2>
            <span className="badge">Fictional Mini-Dataset Demo</span>
          </div>
          <div className="equation">
            <div>
              <strong>{demo.query_a.count}</strong>Query A ·{" "}
              {demo.query_a.label}
            </div>
            −
            <div>
              <strong>{demo.query_b.count}</strong>Query B ·{" "}
              {demo.query_b.label}
            </div>
            =
            <div className="warning">
              <strong>{demo.difference}</strong>person exposed
            </div>
          </div>
          <p>{demo.explanation}</p>
          <h3>Defenses</h3>
          {demo.defenses.map((d) => (
            <p key={d}>
              <ShieldCheck /> {d}
            </p>
          ))}
        </article>
      )}
    </>
  );
}
function App() {
  const [tab, setTab] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  async function reload() {
    setError("");
    try {
      const [stats, research, codes] = await Promise.all(
        ["/stats", "/research-question", "/codes"].map((p) => request(p)),
      );
      setData({ stats, research, codes });
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    reload();
  }, []);
  const View = [Overview, Research, Builder, Privacy][tab];
  return (
    <>
      <aside>
        <div className="brand">
          <Activity />
          ClinQuery
        </div>
        <nav>
          {tabs.map(([label, Icon], i) => (
            <button
              key={label}
              className={i === tab ? "active" : ""}
              onClick={() => setTab(i)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <footer>
          <ShieldCheck /> Aggregate counts only
        </footer>
      </aside>
      <main>
        <header className="line">
          <h1>{tabs[tab][2]}</h1>
          {data?.stats.tables && (
            <span className="badge">
              <CalendarDays /> Date shifting{" "}
              {data.stats.dates_shifted ? "ON" : "OFF"}
            </span>
          )}
        </header>
        {error ? (
          <article role="alert">
            <p>{error}</p>
            <button onClick={reload}>Retry</button>
          </article>
        ) : !data ? (
          <article>Loading clinical aggregates…</article>
        ) : tab === 0 && !data.stats.tables ? (
          <Result data={data.stats} />
        ) : (
          <View {...data} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
