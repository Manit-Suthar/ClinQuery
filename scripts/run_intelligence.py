"""Run privacy-safe clinical measurement anomaly analysis on a local DuckDB build.

Prints aggregate summary statistics only (zero patient IDs, zero raw records).
"""
import argparse
import json
from pathlib import Path
import sys

import duckdb

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.intelligence import AnalysisConfig, analyze_database


def main():
    parser = argparse.ArgumentParser(description="Run aggregate anomaly analysis on ClinQuery DuckDB.")
    parser.add_argument("--db", default="outputs/clean.duckdb", help="Path to DuckDB database.")
    parser.add_argument("--out", default="outputs/intelligence_report.json", help="Output JSON report path.")
    parser.add_argument("--threshold", type=float, default=0.60, help="Isolation Forest anomaly score threshold.")
    parser.add_argument("--trees", type=int, default=64, help="Number of isolation trees.")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic random seed.")
    args = parser.parse_args()

    config = AnalysisConfig(n_trees=args.trees, score_threshold=args.threshold, random_seed=args.seed)
    with duckdb.connect(args.db, read_only=True) as db:
        report = analyze_database(db, config=config)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    ov = report["overview"]
    print(f"analysis_run_id: {report['analysis_run_id']}")
    print(f"dataset_run_id:  {report['dataset_run_id']}")
    print(f"groups_analyzed: {ov['groups_analyzed']}")
    print(f"skipped_insufficient: {ov['groups_skipped_insufficient']}")
    print(f"skipped_constant: {ov['groups_skipped_constant']}")
    print(f"observations_analyzed: {ov['observations_analyzed']}")
    print(f"runtime_seconds: {ov['runtime_seconds']}")
    print(f"ml_runtime_ms:   {ov['ml_runtime_ms']}")
    print(f"stat_runtime_ms: {ov['statistical_runtime_ms']}")
    print(f"peak_python_memory_mib: {ov['peak_python_memory_mib']}")
    print("\nTop 10 groups by Isolation Forest flagged %:")
    for g in report["groups"][:10]:
        ifl = g["methods"]["isolation_forest"]["flagged"]
        iqr = g["methods"]["iqr"]["flagged"]
        mad = g["methods"]["mad"]["flagged"] if g["methods"]["mad"]["applicable"] else None
        cons = g["agreement"]["consensus"]
        print(
            f"  {g['code']} ({g['label']}, {g['unit']}): n={g['numeric_count']}, "
            f"IF={ifl['pct']}% ({ifl['count']}), "
            f"IQR={iqr['pct'] if iqr else 'n/a'}%, "
            f"MAD={mad['pct'] if mad else 'n/a'}%, "
            f"consensus={cons['count']}"
        )


if __name__ == "__main__":
    main()
