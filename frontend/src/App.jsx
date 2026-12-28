import Pipeline from "./components/Pipeline";
import {
  Activity,
  Home as House,
  FolderInput,
  ListChecks,
  Target,
  Search,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { request, localSession } from "./api";
import Overview from "./views/Overview";
import Research from "./views/Research";
import Console from "./views/Console";
import Privacy from "./views/Privacy";
import Studio from "./views/Studio";

const pages = [
  ["Home", Home, House],
  ["Import Data", Studio, FolderInput],
  ["Data Quality", Overview, ListChecks],
  ["Challenge Benchmark", Research, Target],
  ["Research Explorer", Console, Search],
  ["Privacy & Safety", Privacy, ShieldCheck],
];

const sources = [
  ["patients", "Patient history"],
  ["conditions", "Diagnoses"],
  ["medications", "Prescriptions"],
  ["observations", "Measurements"],
];

function Home({ stats, go, options, enabled }) {
  const active = stats?.tables;
  const actions = [
    [2, "Review cleaning and unusual measurements", ListChecks],
    [3, "Run the Dumroo benchmark", Target],
    [4, "Ask a research question", Search],
    [5, "Run safety tests and explore privacy", ShieldCheck],
  ];
  return (
    <>
      <div className="welcome">
        <div>
          <div className="eyebrow">
            <ShieldCheck /> Synthetic data only
          </div>
          <h1>Clinical research without exposing patient records</h1>
          <p>
            Connect four CSV files, check data quality and count unique
            patients. ClinQuery removes direct identifiers and hides groups
            smaller than ten.
          </p>
          <div className="actions">
            {stats && (
              <button className="action" onClick={() => go(4)}>
                Continue researching <ArrowRight />
              </button>
            )}
            <button
              className={stats ? "secondary" : "action"}
              onClick={() => go(1)}
            >
              {stats ? "Import another dataset" : "Import clinical data"}
            </button>
          </div>
          {options?.sample ? (
            <button className="sample-link" onClick={() => go(1, "root")}>
              <FolderInput /> Explore the supplied sample dataset
            </button>
          ) : (
            <p>
              {enabled
                ? "Check local access and file availability in Import Data."
                : "Local imports are disabled on this service."}
            </p>
          )}
        </div>
        <aside className="source-summary">
          <div className="between">
            <h2>{stats ? "Processed dataset active" : "Required files"}</h2>
            {active && <span>Version {stats.run_id.slice(0, 8)}</span>}
          </div>
          <p>
            {active
              ? "Accepted records by source"
              : stats
                ? "Results hidden for privacy"
                : "Use one synthetic export with these four files."}
          </p>
          <dl>
            {sources.map(([key, name]) => (
              <div key={key}>
                <dt>{key}.csv</dt>
                <dd>
                  {active ? active[key].accepted_rows.toLocaleString() : name}
                </dd>
              </div>
            ))}
          </dl>
          <div className="between">
            {active ? (
              <span>Date protection {stats.dates_shifted ? "on" : "off"}</span>
            ) : (
              <span>
                {options?.sample
                  ? "Sample dataset available"
                  : options
                    ? "Sample dataset unavailable"
                    : "No public preview"}
              </span>
            )}
            {active && (
              <button onClick={() => go(2)}>
                View dataset summary <ArrowRight />
              </button>
            )}
          </div>
        </aside>
      </div>
      <section className="workflow">
        {active ? (
          <Pipeline tables={active} />
        ) : (
          <div>
            <h2>Prepare your first dataset</h2>
            <ol className="sequence">
              <li>
                Choose the supplied sample or select all four synthetic files
                together.
              </li>
              <li>Validate headers, then decide whether to protect dates.</li>
              <li>
                Process the files and review rejections before activating the
                dataset.
              </li>
            </ol>
          </div>
        )}
        <div className="shortcuts">
          <h2>Research tools</h2>
          {actions.map(([i, label, Icon]) => (
            <button key={i} onClick={() => go(i)}>
              <Icon />
              {label}
              <ArrowRight />
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

export default function App() {
  const [page, setPage] = useState(0),
    [visited, setVisited] = useState([0]),
    [sample, setSample] = useState(0);
  const [data, setData] = useState(null),
    [failure, setFailure] = useState(false);
  const [token, setToken] = useState(""),
    [options, setOptions] = useState(null);
  const [saved, setSaved] = useState([]),
    [history, setHistory] = useState([]);
  const [comparison, setComparison] = useState(null);
  function go(i, source) {
    if (source === "root") setSample((s) => s + 1);
    setVisited((v) => (v.includes(i) ? v : [...v, i]));
    setPage(i);
    window.scrollTo(0, 0);
  }
  const load = useCallback(async (...args) => {
    try {
      return await request(...args);
    } catch (e) {
      if (e instanceof TypeError || e.name === "TimeoutError") setFailure(true);
      throw e;
    }
  }, []);
  const admin = useCallback(
    (path, body, headers = {}) =>
      load("/pipeline" + path, body, {
        headers: { "X-ClinQuery-Studio-Token": token, ...headers },
      }),
    [load, token],
  );
  const connect = useCallback(async () => {
    setFailure(false);
    setData(null);
    setHistory([]);
    setSaved([]);
    try {
      const { enabled } = await load("/studio-status");
      const stats = await load("/stats").catch((e) => {
        if (e.status !== 503) throw e;
        return null;
      });
      const codes = stats ? await load("/codes") : null;
      setData({ stats, codes, enabled });
    } catch {
      setFailure(true);
    }
  }, [load]);
  useEffect(() => {
    localSession()
      .then(setToken)
      .catch(() => setToken(""));
    connect();
  }, [connect]);
  useEffect(() => {
    if (token)
      admin("/options")
        .then(setOptions)
        .catch(() => {
          setToken("");
          setOptions(null);
        });
  }, [token, admin]);
  useEffect(() => {
    if (!data || failure) return;
    const id = setInterval(
      () => load("/health").catch(() => setFailure(true)),
      15000,
    );
    return () => clearInterval(id);
  }, [data, failure, load]);
  return (
    <>
      <header>
        <div className="wrap masthead">
          <div className="wordmark">
            <Activity />
            ClinQuery
          </div>
          <div className="metadata">
            <span className={data && !failure ? "online" : ""}>
              {failure
                ? "Service unavailable"
                : data
                  ? "System ready"
                  : "Connecting…"}
            </span>
          </div>
        </div>
      </header>
      <div className="wrap">
        <nav aria-label="Main">
          {pages.map(([label, , Icon], i) => (
            <button
              key={label}
              aria-current={i === page ? "page" : undefined}
              onClick={() => go(i)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        {failure ? (
          <main className="offline" role="alert">
            <h1>Service unavailable</h1>
            <p>Check that the service is running and try again.</p>
            <button className="action" onClick={connect}>
              Reconnect
            </button>
          </main>
        ) : !data ? (
          <p role="status" className="loading">
            Checking dataset…
          </p>
        ) : (
          visited.map((i) => {
            const View = pages[i][1];
            return (
              <main key={i} hidden={i !== page}>
                {!data.stats && [2, 3, 4].includes(i) ? (
                  <div className="study-intro">
                    <div>
                      <h1>{pages[i][0]}</h1>
                      <p>
                        Choose the supplied sample or four synthetic files.
                        Validate, process and select the dataset to begin.
                      </p>
                    </div>
                    <button className="action" onClick={() => go(1)}>
                      Import clinical data
                    </button>
                  </div>
                ) : (
                  <View
                    {...data}
                    go={go}
                    load={load}
                    options={options}
                    admin={admin}
                    setToken={setToken}
                    sample={sample}
                    saved={saved}
                    setSaved={setSaved}
                    history={history}
                    setHistory={setHistory}
                    comparison={comparison}
                    activate={(pair) => {
                      setComparison(pair);
                      setVisited([0, 2]);
                      go(2);
                      connect();
                    }}
                  />
                )}
              </main>
            );
          })
        )}
      </div>
    </>
  );
}
