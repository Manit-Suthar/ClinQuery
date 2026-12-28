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
  const [token, setToken] = useState("");
  const [datasets, setDatasets] = useState([]);
  const [dataset, setDataset] = useState("");
  const [shift, setShift] = useState(false);
  const [validated,setValidated]=useState(false);
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  return <section className="guide studio">
    <h2>Pipeline Studio</h2>
    <p>Build a candidate from an approved local folder, then activate it for research.</p>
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
      <label>Approved folder<select value={dataset} onChange={e => {setDataset(e.target.value);setValidated(false);}}>
        {datasets.map((id, i) => <option key={id} value={id}>{id === "root" ? "Configured root" : "Approved folder " + (i + 1)}</option>)}
      </select></label>
      <label className="studio-checkbox"><input type="checkbox" checked={shift} onChange={e => setShift(e.target.checked)}/> Shift dates per patient</label>
      <button type="button" disabled={busy || job?.state === "running"} onClick={() => execute(async () => {
        setValidated(false);
        await studioRequest("/validate", token, {dataset,shift_dates:shift});
        setValidated(true);
      })}>Validate headers</button>
      {validated && <p role="status">All four required headers passed.</p>}
      <button className="action" disabled={busy || job?.state === "running"}
        onClick={() => execute(async () => setJob(await studioRequest("/runs", token, {dataset, shift_dates:shift})))}>
        Build candidate
      </button>
    </>}
    {error && <p className="alert" role="alert">{error}</p>}
    {error && job?.state === "running" && <button onClick={()=>{setError("");setJob({...job});}}>Resume polling</button>}
    {job && <div className="translation" aria-live="polite">
      <strong>{job.state} · {job.stage}</strong><p>{job.rows.toLocaleString()} rows processed in this stage · {job.elapsed_seconds}s elapsed</p>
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
  </section>;
}
