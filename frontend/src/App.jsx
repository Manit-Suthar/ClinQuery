import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { request } from "./api";
import { indexLabel } from "./components/AnimatedNumber";
import Overview from "./views/Overview";
import Research from "./views/Research";
import Console from "./views/Console";
import Privacy from "./views/Privacy";

const sections = [
  ["Overview", Overview],
  ["Research Cohort", Research],
  ["Query Console", Console],
  ["Privacy Lab", Privacy],
];

export default function App() {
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
          <div className="wordmark">ClinQuery</div>
          <div className="metadata mono">
            <span className={connected ? "online" : ""}>
              {connected
                ? "API connected"
                : failure
                  ? "API unavailable"
                  : "Connecting"}
            </span>
            {connected && shifted != null && (
              <span>Date shift: {shifted ? "ON" : "OFF"}</span>
            )}
          </div>
        </div>
      </header>
      <div className="wrap">
        {connected ? (
          <>
            <nav aria-label="Research views">
              {sections.map(([label], index) => (
                <button
                  key={label}
                  aria-current={page === index ? "page" : undefined}
                  onClick={() => setPage(index)}
                >
                  <span className="mono">{indexLabel(index)}</span>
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
                <View {...data} load={load} openResearch={() => setPage(1)} />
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
            <button className="action" onClick={connect}>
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
