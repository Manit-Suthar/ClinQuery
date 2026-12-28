import {
  Activity,
  Server,
  CalendarClock,
  GitMerge,
  Filter,
  SlidersHorizontal,
  ShieldAlert,
  Workflow,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { request } from "./api";
import { indexLabel } from "./components/AnimatedNumber";
import Overview from "./views/Overview";
import Research from "./views/Research";
import Console from "./views/Console";
import Privacy from "./views/Privacy";
import Studio from "./views/Studio";

const sections = [
  ["Overview", Overview, GitMerge],
  ["Research Cohort", Research, Filter],
  ["Query Console", Console, SlidersHorizontal],
  ["Privacy Lab", Privacy, ShieldAlert],
  ["Pipeline Studio", Studio, Workflow],
];

export default function App() {
  const [saved, setSaved] = useState([]);
  const [history, setHistory] = useState([]);
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState("");
  const reduced = useReducedMotion();
  const View = sections[page][1];

  const load = useCallback(async (path, body) => {
    try {
      return await request(path, body);
    } catch (error) {
      if (error instanceof TypeError || error.name === "TimeoutError") {
        setFailure("offline");
      }
      throw error;
    }
  }, []);

  const connect = useCallback(async () => {
    setFailure("");
    setData(null);
    setHistory([]);
    try {
      const [stats, research, codes] = await Promise.all(
        ["/stats", "/research-question", "/codes"].map((path) => load(path)),
      );
      setData({ stats, research, codes });
    } catch (error) {
      setFailure((current) => current || error.message);
    }
  }, [load]);

  useEffect(() => {
    connect();
  }, [connect]);
  useEffect(() => {
    if (!data || failure) return;
    const timer = setInterval(() => {
      request("/health").catch(() => setFailure("offline"));
    }, 15000);
    return () => clearInterval(timer);
  }, [data, failure]);

  const connected = data && !failure;
  const shifted = data?.stats.dates_shifted;
  return (
    <>
      <header>
        <div className="wrap masthead">
          <div className="wordmark">
            <Activity size={18} />
            ClinQuery
          </div>
          <div className="metadata mono">
            <span className={connected ? "online" : ""}>
              <Server />
              {connected
                ? "API connected"
                : failure
                  ? "API unavailable"
                  : "Connecting"}
            </span>
            {connected && shifted != null && (
              <span>
                <CalendarClock />
                Date shift: {shifted ? "ON" : "OFF"}
              </span>
            )}
          </div>
        </div>
      </header>
      <div className="wrap">
        {connected ? (
          <>
            <nav aria-label="Research views">
              {sections.map(([label, , Icon], index) => (
                <button
                  key={label}
                  aria-current={page === index ? "page" : undefined}
                  onClick={() => setPage(index)}
                >
                  <span className="mono">
                    <Icon />
                    {indexLabel(index)}
                  </span>
                  {label}
                  {page === index && (
                    <motion.span
                      className="underline"
                      layoutId="active-nav"
                      transition={{
                        duration: reduced ? 0 : 0.35,
                        ease: [0.2, 0.7, 0.25, 1],
                      }}
                    />
                  )}
                </button>
              ))}
            </nav>
            <AnimatePresence mode="wait">
              <motion.main
                key={page}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: reduced ? 0 : 0.25 }}
              >
                <View
                  {...data}
                  saved={saved}
                  setSaved={setSaved}
                  history={history}
                  setHistory={setHistory}
                  activate={() => { setPage(0); connect(); }}
                  load={load}
                  openResearch={() => setPage(1)}
                  openStudio={() => setPage(4)}
                />
              </motion.main>
            </AnimatePresence>
          </>
        ) : failure ? (
          <main className="offline" role="alert">
            <h1>
              {failure === "offline" ? "The research API is offline." : failure}
            </h1>
            {failure === "offline" && (
              <>
                <p>Start FastAPI from the project directory, then reconnect.</p>
                <code>.venv/bin/python -m uvicorn src.api:app</code>
              </>
            )}
            <Studio activate={() => { setPage(0); connect(); }} />
            <button className="action" onClick={connect}>
              <RotateCcw />
              Reconnect
            </button>
          </main>
        ) : (
          <p role="status" className="mono loading">
            Loading clinical aggregates…
          </p>
        )}
      </div>
    </>
  );
}
