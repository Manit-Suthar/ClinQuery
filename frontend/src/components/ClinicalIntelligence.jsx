import { useEffect, useState } from "react";
import { Activity, RefreshCw, ShieldCheck } from "lucide-react";
import { number } from "./AnimatedNumber";

function fmtPct(entry) {
  if (!entry) return "n/a";
  if (entry.suppressed) return "Suppressed";
  return `${entry.pct.toFixed(2)}%`;
}

function fmtCount(entry) {
  if (!entry) return "n/a";
  if (entry.suppressed) return "Hidden";
  return number(entry.count);
}

function DistributionChart({ group }) {
  const bins = group.histogram || [];
  if (!bins.length) return null;
  const maxCount = Math.max(
    1,
    ...bins.map((b) => (b.suppressed || b.count == null ? 0 : b.count)),
  );
  const width = 620;
  const height = 160;
  const padX = 28;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const barW = plotW / bins.length;
  const minVal = group.summary.min;
  const maxVal = group.summary.max;
  const span = Math.max(1e-9, maxVal - minVal);
  const xFor = (v) => padX + ((v - minVal) / span) * plotW;

  const fence = group.methods.iqr?.fence;
  const lowerX = fence
    ? xFor(Math.max(minVal, Math.min(maxVal, fence.lower_fence)))
    : null;
  const upperX = fence
    ? xFor(Math.max(minVal, Math.min(maxVal, fence.upper_fence)))
    : null;
  const medianX = xFor(group.summary.median);

  return (
    <figure className="intel-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Aggregate histogram for ${group.label} (${group.code}) in ${group.unit}`}
      >
        <defs>
          <pattern
            id="suppressed-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="#b5b1a6"
              strokeWidth="1.5"
            />
          </pattern>
        </defs>

        {bins.map((bin, i) => {
          const x = padX + i * barW + 2;
          const w = Math.max(2, barW - 4);
          if (bin.suppressed) {
            return (
              <rect
                key={i}
                x={x}
                y={padTop + plotH - 12}
                width={w}
                height={12}
                fill="url(#suppressed-hatch)"
                stroke="#dcd8ce"
                strokeWidth="1"
              >
                <title>{`${bin.low}–${bin.high} ${group.unit}: suppressed (< 10 observations)`}</title>
              </rect>
            );
          }
          const h = ((bin.count || 0) / maxCount) * plotH;
          return (
            <rect
              key={i}
              x={x}
              y={padTop + plotH - h}
              width={w}
              height={Math.max(0, h)}
              fill="#174038"
              fillOpacity="0.82"
            >
              <title>{`${bin.low}–${bin.high} ${group.unit}: ${number(bin.count)} observations`}</title>
            </rect>
          );
        })}

        <line
          x1={padX}
          y1={padTop + plotH}
          x2={padX + plotW}
          y2={padTop + plotH}
          stroke="#dcd8ce"
          strokeWidth="1"
        />

        {lowerX !== null && fence.lower_fence > minVal && (
          <line
            x1={lowerX}
            y1={padTop}
            x2={lowerX}
            y2={padTop + plotH}
            stroke="#b4371a"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
        )}
        {upperX !== null && fence.upper_fence < maxVal && (
          <line
            x1={upperX}
            y1={padTop}
            x2={upperX}
            y2={padTop + plotH}
            stroke="#b4371a"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
        )}
        <line
          x1={medianX}
          y1={padTop - 4}
          x2={medianX}
          y2={padTop + plotH}
          stroke="#141517"
          strokeWidth="1.2"
        />
        <text
          x={medianX}
          y={padTop - 7}
          textAnchor="middle"
          className="intel-svg-label"
        >
          med {group.summary.median}
        </text>
        <text
          x={padX}
          y={height - 10}
          textAnchor="start"
          className="intel-svg-label"
        >
          {minVal}
        </text>
        <text
          x={padX + plotW}
          y={height - 10}
          textAnchor="end"
          className="intel-svg-label"
        >
          {maxVal} {group.unit}
        </text>
      </svg>
      <figcaption className="mono intel-legend">
        <span>
          <i className="swatch forest" /> Aggregate bin count
        </span>
        <span>
          <i className="swatch rust" /> Tukey IQR fence (1.5× IQR)
        </span>
        <span>
          <i className="swatch hatch" /> Hidden for privacy
        </span>
      </figcaption>
    </figure>
  );
}

function FictionalExplainer() {
  // Purely fictional points to explain Isolation Forest intuition safely.
  const pts = [5.1, 5.2, 5.2, 5.3, 5.4, 5.4, 5.5, 5.5, 5.6, 5.7, 9.8];
  const min = 4.8;
  const max = 10.2;
  const xFor = (v) => 24 + ((v - min) / (max - min)) * 472;
  return (
    <details className="intel-explainer">
      <summary>How Isolation Forest works (fictional example)</summary>
      <p>
        Isolation Forest separates measurements with random split thresholds.
        Dense typical values need many splits to isolate, while a distant value
        is isolated quickly with a shorter path. These points are fictional—real
        patient observations are never plotted individually.
      </p>
      <svg
        viewBox="0 0 520 72"
        role="img"
        aria-label="Fictional 1D Isolation Forest illustration"
      >
        <line
          x1="24"
          y1="40"
          x2="496"
          y2="40"
          stroke="#dcd8ce"
          strokeWidth="1"
        />
        <line
          x1={xFor(7.6)}
          y1="12"
          x2={xFor(7.6)}
          y2="62"
          stroke="#b4371a"
          strokeDasharray="3 3"
          strokeWidth="1.2"
        />
        <text
          x={xFor(7.6)}
          y="10"
          textAnchor="middle"
          className="intel-svg-label"
        >
          1st random split isolates 9.8
        </text>
        {pts.map((v, i) => (
          <circle
            key={i}
            cx={xFor(v)}
            cy="40"
            r={v > 8 ? 5.5 : 3.5}
            fill={v > 8 ? "#b4371a" : "#174038"}
            fillOpacity={v > 8 ? 0.95 : 0.72}
          />
        ))}
        <text x="24" y="64" className="intel-svg-label">
          dense cluster (many splits)
        </text>
        <text x="496" y="64" textAnchor="end" className="intel-svg-label">
          isolated point (short path)
        </text>
      </svg>
    </details>
  );
}

export default function ClinicalIntelligence({ load, version }) {
  const [report, setReport] = useState(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    load("/intelligence/summary")
      .then((data) => {
        if (!active) return;
        if (data.dataset_run_id !== version)
          throw Error("Dataset changed. Refresh to continue.");
        setReport(data);
        if (data.groups?.length) {
          const defaultGroup =
            data.groups.find((g) => g.code === "4548-4") || data.groups[0];
          setSelectedKey(`${defaultGroup.code}|${defaultGroup.unit}`);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [load, version]);

  async function runAnalysis() {
    setBusy(true);
    setError("");
    try {
      const data = await load("/intelligence/analyze", {});
      if (data.dataset_run_id !== version)
        throw Error("Dataset changed. Refresh to continue.");
      setReport(data);
      if (data.groups?.length) {
        const defaultGroup =
          data.groups.find((g) => g.code === "4548-4") || data.groups[0];
        setSelectedKey(`${defaultGroup.code}|${defaultGroup.unit}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const groups = report?.groups || [];
  const selected =
    groups.find((g) => `${g.code}|${g.unit}` === selectedKey) ||
    groups[0] ||
    null;

  return (
    <section
      className="ledger intel-section"
      aria-label="Clinical data quality intelligence"
    >
      <div className="between">
        <h2>
          <Activity />
          Unusual measurement analysis
        </h2>
        <span className="mono">
          Advisory only{" "}
          {report?.status === "ready" &&
            " · " + report.records_modified + " records modified"}
        </span>
      </div>

      <p className="intel-notice">
        ClinQuery looks for measurements that are statistically unusual compared
        with similar measurements. Unusual does not necessarily mean incorrect.
        Analysis never edits or deletes records.
      </p>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {!report && !error && (
        <p className="mono">Checking cached anomaly analysis…</p>
      )}

      {report?.status === "not_run" && (
        <div className="intel-empty">
          <p>
            {report.can_analyze === false
              ? "Analysis has not been provisioned by the host."
              : "Run a read-only comparison of similar measurements."}
          </p>
          {report.can_analyze !== false && (
            <button className="action" disabled={busy} onClick={runAnalysis}>
              <RefreshCw />
              {busy ? "Analyzing…" : "Analyze measurements"}
            </button>
          )}
        </div>
      )}

      {report?.status === "ready" && (
        <>
          <dl className="intel-stats">
            <div>
              <dt className="mono">Groups analyzed</dt>
              <dd>{number(report.overview.groups_analyzed)}</dd>
            </div>
            <div>
              <dt className="mono">Observations</dt>
              <dd>{number(report.overview.observations_analyzed)}</dd>
            </div>
            <div>
              <dt className="mono">Skipped (small / constant)</dt>
              <dd>
                {report.overview.groups_skipped_insufficient} /{" "}
                {report.overview.groups_skipped_constant}
              </dd>
            </div>
            <div>
              <dt className="mono">Analysis time</dt>
              <dd>{report.overview.runtime_seconds}s</dd>
            </div>
          </dl>

          {!selected && (
            <p>
              No group has enough comparable measurements from distinct
              patients.
            </p>
          )}
          {selected && (
            <div className="intel-detail">
              <div className="between intel-controls">
                <label className="intel-picker">
                  <span className="mono">Inspect measurement group</span>
                  <span className="select">
                    <select
                      aria-label="Inspect measurement group"
                      value={`${selected.code}|${selected.unit}`}
                      onChange={(e) => setSelectedKey(e.target.value)}
                    >
                      {groups.map((g) => (
                        <option
                          key={`${g.code}|${g.unit}`}
                          value={`${g.code}|${g.unit}`}
                        >
                          {g.label} ({g.code}, {g.unit}) — n=
                          {number(g.numeric_count)}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
                <span className="mono intel-meta">
                  <ShieldCheck size={14} /> Run{" "}
                  {report.dataset_run_id.slice(0, 8)}
                </span>
              </div>

              <p>
                Each bar groups measurements in the same unit. Hatched ranges
                protect small groups. Machine learning flags for review ·{" "}
                {fmtCount(selected.methods.isolation_forest.flagged)}.
              </p>
              <DistributionChart group={selected} />
              <details>
                <summary>
                  Compare machine learning and statistical methods
                </summary>
                <p>
                  Isolation Forest uses machine learning. IQR flags values
                  outside the typical middle range. MAD looks for values far
                  from the median.
                </p>

                <table
                  className="intel-table"
                  aria-label="Method comparison for selected lab group"
                >
                  <thead>
                    <tr>
                      <th scope="col">Method</th>
                      <th scope="col">Type</th>
                      <th scope="col">Flagged</th>
                      <th scope="col">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">
                        Isolation Forest (score ≥{" "}
                        {selected.methods.isolation_forest.score_threshold})
                      </th>
                      <td>Unsupervised ML</td>
                      <td>
                        {fmtCount(selected.methods.isolation_forest.flagged)}
                      </td>
                      <td>
                        {fmtPct(selected.methods.isolation_forest.flagged)}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Tukey IQR fence (1.5× IQR)</th>
                      <td>Statistical baseline</td>
                      <td>
                        {selected.methods.iqr.applicable
                          ? fmtCount(selected.methods.iqr.flagged)
                          : "n/a"}
                      </td>
                      <td>
                        {selected.methods.iqr.applicable
                          ? fmtPct(selected.methods.iqr.flagged)
                          : "n/a"}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Modified Z-score (MAD &gt; 3.5)</th>
                      <td>Statistical baseline</td>
                      <td>
                        {selected.methods.mad.applicable
                          ? fmtCount(selected.methods.mad.flagged)
                          : "n/a"}
                      </td>
                      <td>
                        {selected.methods.mad.applicable
                          ? fmtPct(selected.methods.mad.flagged)
                          : "n/a"}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Consensus (ML ∩ Statistical)</th>
                      <td>Agreement</td>
                      <td>{fmtCount(selected.agreement.consensus)}</td>
                      <td>{fmtPct(selected.agreement.consensus)}</td>
                    </tr>
                  </tbody>
                </table>
              </details>
            </div>
          )}

          <FictionalExplainer />
        </>
      )}
    </section>
  );
}
