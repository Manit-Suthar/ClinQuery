import { useEffect, useState } from "react";
import { api } from "../api";

async function studioRequest(path, token, body) {
  const response = await fetch(api + "/pipeline" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "X-ClinQuery-Studio-Token": token },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.detail || "Pipeline request failed.");
  return json;
}

export default function Studio({ activate }) {
  const [enabled, setEnabled] = useState(null);
  const [token, setToken] = useState("");
  const [datasets, setDatasets] = useState([]);
  const [dataset, setDataset] = useState("");
  const [shift, setShift] = useState(false);
  const [validated,setValidated]=useState(false);
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(api + "/studio-status", { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => setEnabled(data.enabled))
      .catch(() => {
        if (!controller.signal.aborted) setEnabled(false);
      });
    return () => controller.abort();
  }, []);

  async function execute(operation) {
    setBusy(true);
    setError("");
    try { await operation(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (job?.state !== "running") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const latest = await studioRequest("/runs/" + job.id, token);
        if (!cancelled) setJob(latest);
      } catch (failure) {
        if (!cancelled) setError(failure.message);
      }
    }, 700);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [job, token]);

  const stages = ["validating", "patients", "conditions", "medications", "observations", "finalizing"];
  const current = stages.indexOf(job?.stage);
  return <section className="studio">
    <header className="study-intro"><div><h1>Pipeline Studio</h1>
    <p>Validate four source files, build a private candidate and activate it for research.</p></div></header>
    <ol className="stage-ledger" aria-label="Pipeline stages">
      {stages.map((stage,index)=><li key={stage} aria-current={current===index ? "step" : undefined}
        data-complete={job?.state==="ready" || current>index}>{stage}</li>)}
    </ol>
    {enabled !== true ? <div className="studio-step">
      {enabled === null ? <p role="status">Checking local Studio…</p> : <>
        <h3>Start the Studio-enabled API</h3>
        <p>Stop the existing API first, then run this from the project root and reload this page.</p>
        <pre>.venv/bin/python -m scripts.start_studio --input-dir ./coherent-clinical-data-csv</pre>
      </>}
    </div> : <div className="studio-layout">
    <div className="studio-step">
    <h3>1. Connect and validate</h3>
    <p>The launcher writes your private token to <code>outputs/.studio-token</code>.</p>
    <label>Local Studio token<input type="password" autoComplete="off" value={token}
      onChange={e => setToken(e.target.value)} disabled={job?.state === "running"}/></label>
    <button className="action" disabled={!token || busy || job?.state === "running"}
      onClick={() => execute(async () => {
        const result = await studioRequest("/datasets", token);
        setDatasets(result.datasets);
        setDataset(result.datasets[0] || "");
        const {runs}=await studioRequest("/runs", token);
        if(runs.length) setJob(runs[0]);
        if (!result.datasets.length) setError("No approved folders contain all four inputs.");
      })}>Find approved folders</button>
    {!!datasets.length && <>
      <label>Approved folder<select disabled={busy || job?.state === "running"} value={dataset} onChange={e => {setDataset(e.target.value);setValidated(false);}}>
        {datasets.map((id, i) => <option key={id} value={id}>{id === "root" ? "Configured root" : "Approved folder " + (i + 1)}</option>)}
      </select></label>
      <label className="studio-checkbox"><input type="checkbox" disabled={busy || job?.state === "running"} checked={shift} onChange={e => setShift(e.target.checked)}/> Shift dates per patient</label>
      <button type="button" disabled={busy || job?.state === "running"} onClick={() => execute(async () => {
        setValidated(false);
        await studioRequest("/validate", token, {dataset,shift_dates:shift});
        setValidated(true);
      })}>Validate headers</button>
      {validated && <p role="status">All four required headers passed.</p>}
      <button className="action" disabled={busy || job?.state === "running"}
        onClick={() => execute(async () => {
          setJob(null);
          setJob(await studioRequest("/runs", token, {dataset, shift_dates:shift}));
        })}>
        Build candidate
      </button>
    </>}
    {error && <p className="alert" role="alert">{error}</p>}
    {error && job?.state === "running" && <button onClick={()=>{setError("");setJob({...job});}}>Resume polling</button>}
    </div>
    <div className="studio-step">
    <h3>2. Review and activate</h3>
    {!job && <p>Processing progress and validation results will appear here.</p>}
    {job && <div className="translation" aria-live="polite">
      <strong>{job.state === "ready" ? "Validated candidate" : job.state+" · "+job.stage}</strong><p>{job.rows.toLocaleString()} rows processed in this stage · {job.elapsed_seconds}s elapsed</p>
      {job.error && <p className="alert">{job.error}</p>}
      {job.state === "ready" && <>
        <details><summary>Review normalization and rejections</summary>
          <pre>{JSON.stringify({normalization:job.normalization,rejections:job.rejections},null,2)}</pre>
        </details>
        <button className="action" disabled={busy} onClick={() => execute(async () => {
          await studioRequest("/runs/" + job.id + "/activate", token, {});
          activate();
        })}>Activate dataset</button>
      </>}
    </div>}
    </div>
    </div>}
  </section>;
}
