import { useEffect, useState } from "react";
import { request } from "../api";

function Unlock({ setToken }) {
  const [error, setError] = useState("");
  async function unlock(event) {
    event.preventDefault();
    const key = event.target.elements.key.value.trim();
    event.target.reset();
    try {
      await request("/pipeline/options", undefined, {
        headers: { "X-ClinQuery-Studio-Token": key },
      });
      setToken(key);
    } catch {
      setError("Access denied. Use the current local launcher.");
    }
  }
  return (
    <section className="guide">
      <h2>Local access required</h2>
      <p>
        Use the browser tab opened by the local launcher. If you refreshed it,
        unlock imports with the current private token.
      </p>
      <form onSubmit={unlock}>
        <label>
          Studio token
          <input required type="password" name="key" autoComplete="off" />
        </label>
        <button className="action">Unlock imports</button>
      </form>
      <p role="alert">{error}</p>
    </section>
  );
}

export default function Studio({
  enabled,
  options,
  admin,
  activate,
  stats,
  sample,
  setToken,
}) {
  const [source, setSource] = useState(""),
    [files, setFiles] = useState([]);
  const [confirmed, confirm] = useState(false),
    [valid, validate] = useState(false),
    [shift, setShift] = useState(false);
  const [job, setJob] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function reset() {
    validate(false);
    setJob(null);
    setError("");
    setShift(false);
  }
  useEffect(() => {
    if (options && !source) setSource(options.datasets[0] || "upload");
  }, [options, source]);
  useEffect(() => {
    if (sample && !busy) {
      reset();
      confirm(false);
      setSource("root");
    }
  }, [sample]);
  useEffect(() => {
    if (job?.state !== "running") return;
    const timer = setTimeout(
      () =>
        admin("/runs/" + job.id)
          .then((next) => {
            setJob(next);
            setBusy(next.state === "running");
            if (next.state === "failed")
              setError(next.error + " The active dataset is unchanged.");
          })
          .catch((e) => {
            setBusy(false);
            setError(e.message);
          }),
      800,
    );
    return () => clearTimeout(timer);
  }, [job, admin]);
  const upload = source === "upload";
  const names = Object.keys(options?.columns || {});
  const ordered = names.map((name) => files.find((f) => f.name === name));
  const issues = files.some((f) => !names.includes(f.name))
    ? "Unexpected filename. Select only the four listed CSVs."
    : new Set(files.map((f) => f.name)).size !== files.length
      ? "Duplicate file selection."
      : ordered.some((f) => !f)
        ? "Select all four files together."
        : files.some((f) => !f.size || f.size > options.limits.file) ||
            files.reduce((n, f) => n + f.size, 0) > options?.limits.total
          ? "Empty file or size limit exceeded."
          : "";
  async function perform(fn) {
    setBusy(true);
    setError("");
    try {
      const next = await fn();
      if (next?.state === "running") {
        setJob(next);
        return;
      }
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }
  async function check() {
    if (!upload) await admin("/validate", { dataset: source });
    else
      for (const file of ordered) {
        const header = (await file.slice(0, 65536).text())
          .split(/\r?\n/)[0]
          .split(",")
          .map((h) => h.replace(/^"|"$/g, ""));
        const missing = options.columns[file.name].filter(
          (col) => !header.includes(col),
        );
        if (missing.length)
          throw Error(file.name + " needs " + missing.join(", "));
        if (new Set(header).size !== header.length)
          throw Error(file.name + " has duplicate columns.");
      }
    validate(true);
  }
  function process() {
    setJob(null);
    if (!upload) return admin("/runs", { dataset: source, shift_dates: shift });
    return admin("/upload?shift_dates=" + shift, new Blob(ordered), {
      "X-Synthetic-Only": "confirmed",
      "X-CSV-Files": JSON.stringify(ordered.map((f) => [f.name, f.size])),
    });
  }
  async function useDataset() {
    await admin("/runs/" + job.id + "/activate", {});
    activate(job.comparison);
  }
  return (
    <>
      <header className="study-intro">
        <div>
          <h1>Import Data</h1>
          <p>
            Use synthetic data only.{" "}
            {stats
              ? "Your current dataset stays active until you choose the new one."
              : "No processed dataset is active."}
          </p>
        </div>
      </header>
      {!enabled ? (
        <p>
          Imports are disabled on this service. Use the local app for data
          processing.
        </p>
      ) : !options ? (
        <Unlock setToken={setToken} />
      ) : (
        <>
          <div className="import-layout">
            <fieldset disabled={busy} className="import">
              <h2>1. Select a dataset</h2>
              <p>
                {options.sample
                  ? "Sample dataset available"
                  : "Sample dataset unavailable"}
              </p>
              <div className="actions">
                {[...options.datasets, "upload"].map((id, i) => (
                  <button
                    className="secondary"
                    key={id}
                    aria-pressed={source === id}
                    onClick={() => {
                      reset();
                      confirm(false);
                      setSource(id);
                    }}
                  >
                    {id === "upload"
                      ? "Select four CSV files"
                      : id === "root" && options.sample
                        ? "Supplied sample dataset"
                        : "Approved folder " + (i + 1)}
                  </button>
                ))}
              </div>
              {upload && (
                <>
                  <label>
                    Choose CSV files
                    <input
                      type="file"
                      multiple
                      accept=".csv"
                      onChange={(e) => {
                        reset();
                        confirm(false);
                        setFiles([...e.target.files]);
                      }}
                    />
                  </label>
                  <p>
                    Up to {options.limits.file / 2 ** 20} MiB each and{" "}
                    {options.limits.total / 2 ** 20} MiB combined.
                  </p>
                  {issues && <p role="alert">{issues}</p>}
                </>
              )}
              <ul className="files">
                {names.map((name, i) => (
                  <li key={name}>
                    <b>{name}</b>
                    <span>
                      {upload
                        ? ordered[i]
                          ? ordered[i].size.toLocaleString() + " bytes"
                          : "Missing"
                        : "Available"}
                    </span>
                    <span>
                      {valid
                        ? "Headers verified"
                        : options.columns[name].join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
              <label className="check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => {
                    reset();
                    confirm(e.target.checked);
                  }}
                />
                I confirm these records are synthetic.
              </label>
              <button
                className="action"
                disabled={
                  !source || !confirmed || valid || Boolean(upload && issues)
                }
                onClick={() => perform(check)}
              >
                {valid ? "Files validated" : "Validate files"}
              </button>
              {valid && (
                <section>
                  <h2>2. Choose privacy settings</h2>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={shift}
                      onChange={(e) => {
                        setShift(e.target.checked);
                        setJob(null);
                      }}
                    />
                    Protect patient dates
                  </label>
                  <p>
                    Moves each patient’s dates together and preserves the time
                    between events. Changing this setting requires processing
                    again.
                  </p>
                  <button className="action" onClick={() => perform(process)}>
                    Process dataset
                  </button>
                </section>
              )}
            </fieldset>
            <aside className="import-progress">
              <h2>Import progress</h2>
              <ol className="sequence">
                <li aria-current={!valid ? "step" : undefined}>
                  {valid
                    ? "File headers verified"
                    : "Select and validate all four files"}
                </li>
                <li aria-current={valid && !job ? "step" : undefined}>
                  {valid
                    ? "Date protection " + (shift ? "on" : "off")
                    : "Choose date protection after validation"}
                </li>
                <li
                  aria-current={job?.state === "running" ? "step" : undefined}
                >
                  {job?.state === "ready"
                    ? "Processing complete"
                    : job?.state === "failed"
                      ? "Processing failed"
                      : "Process records and check references"}
                </li>
                <li aria-current={job?.state === "ready" ? "step" : undefined}>
                  Review results and activate
                </li>
              </ol>
              <p>
                Protecting dates moves each patient’s events together. Reprocess
                to change this choice.
              </p>
            </aside>
          </div>
          {busy && (
            <p className="notice" role="status">
              {job?.state === "running"
                ? job.stage +
                  " · " +
                  job.rows.toLocaleString() +
                  " rows processed"
                : "Working…"}
            </p>
          )}
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          {job?.state === "ready" && (
            <section className="guide">
              <h2>3. Review results</h2>
              <p>
                Processed in {job.elapsed_seconds}s · Date protection{" "}
                {job.dates_shifted ? "on" : "off"}
              </p>
              {Object.entries(job.tables).map(([table, row]) => (
                <p key={table}>
                  {table} · {row.accepted_rows.toLocaleString()} accepted ·{" "}
                  {row.rejected_rows.toLocaleString()} rejected
                </p>
              ))}
              {job.rejections.map((r) => (
                <p key={r.source_file + r.reason}>
                  {r.source_file} · {r.reason.replaceAll("_", " ")} ·{" "}
                  {r.row_count}
                </p>
              ))}
              <button
                className="action"
                disabled={busy}
                onClick={() => perform(useDataset)}
              >
                Use processed dataset
              </button>
            </section>
          )}
        </>
      )}
    </>
  );
}
