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

function Home({ stats, go, options, enabled }) {
  return (
    <>
      <div className="welcome">
        <div>
          <div className="eyebrow">
            <ShieldCheck /> Synthetic data only
          </div>
          <h1>Turn clinical records into private research insights.</h1>
          <p>
            ClinQuery helps researchers clean linked patient, diagnosis,
            medication and lab records. It removes identifying details and
            answers questions with group counts. Results below ten patients stay
            hidden.
          </p>
          <div className="actions">
            <button className="action" onClick={() => go(1)}>
              {stats ? "Import another dataset" : "Import clinical data"}{" "}
              <ArrowRight />
            </button>
            {options?.sample && (
              <button className="secondary" onClick={() => go(1, "root")}>
                Explore the supplied sample dataset
              </button>
            )}
          </div>
        </div>
        <aside className="dataset">
          <h2>{stats ? "Processed dataset active" : "Get started"}</h2>
          {stats ? (
            <>
              <p>
                {stats.tables
                  ? stats.tables.patients.accepted_rows.toLocaleString() +
                    " patients · Date protection " +
                    (stats.dates_shifted ? "on" : "off")
                  : "Results hidden for privacy"}
              </p>
              <button className="action" onClick={() => go(4)}>
                Continue researching
              </button>
              <button className="secondary" onClick={() => go(2)}>
                View dataset summary
              </button>
            </>
          ) : (
            <p>
              {enabled
                ? "Select four CSV files or an approved folder, validate the files and choose whether to protect dates."
                : "No verified dataset is available. Ask the host to provision the matching database and report."}
            </p>
          )}
          <p>
            {options
              ? options.sample
                ? "Sample dataset available"
                : "Sample dataset unavailable"
              : enabled
                ? "Open Import Data to check local access."
                : "Local import is disabled."}
          </p>
        </aside>
      </div>
      <section className="home-steps">
        {[
          [
            "Import four CSVs",
            "Use fictional data only. Never upload real patient records.",
            1,
          ],
          [
            "Check data quality",
            "Review rejected rows and unusual measurements before studying a group.",
            2,
          ],
          [
            "Run the challenge",
            "Find adults with type 2 diabetes and a later high HbA1c test after metformin.",
            3,
          ],
        ].map(([label, detail, index]) => (
          <div key={label}>
            <span>0{index}</span>
            <h3>{label}</h3>
            <p>{detail}</p>
          </div>
        ))}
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
                        Process and select a dataset to begin. The database and
                        report must match.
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
