"""Privacy-safe clinical measurement anomaly analysis (review-only).

Implements:
- Isolation Forest (Liu, Ting & Zhou 2008) in pure NumPy (deterministic seed).
- Tukey IQR fence baseline (1.5 * IQR).
- Modified Z-score baseline (MAD, |M| > 3.5, Iglewicz & Hoaglin 1993).

All outputs are aggregate-only and guarded by a minimum cohort/cell threshold.
Never modifies clinical records or exposes individual scores or identifiers.
"""
from __future__ import annotations

import math
import platform
import resource
import threading
import time
import tracemalloc
import uuid
from dataclasses import dataclass
from typing import Any

import numpy as np

from .metadata import PUBLIC_UNITS

CONFIG_VERSION = "clinquery-iforest-v2"
MINIMUM_PATIENTS = 10
MINIMUM_OBSERVATIONS = 30
MINIMUM_CELL = 10
EULER_GAMMA = 0.5772156649015329

# Reviewed display names for well-known LOINC codes (aggregate context only).
KNOWN_LAB_LABELS = {
    "4548-4": "Hemoglobin A1c",
    "10834-0": "Calculated globulin",
    "38483-4": "Creatinine",
    "2339-0": "Glucose",
    "2571-8": "Triglycerides",
    "2093-3": "Total cholesterol",
    "2085-9": "HDL cholesterol",
    "18262-6": "LDL cholesterol",
    "39156-5": "Body mass index (BMI)",
    "29463-7": "Body weight",
    "8302-2": "Body height",
    "8480-6": "Systolic blood pressure",
    "8462-4": "Diastolic blood pressure",
    "8867-4": "Heart rate",
    "9279-1": "Respiratory rate",
    "72514-3": "Pain severity score",
    "2069-3": "Chloride",
    "2947-0": "Sodium",
    "6298-4": "Potassium",
    "6299-2": "Urea nitrogen",
    "20565-8": "Carbon dioxide",
    "49765-1": "Calcium",
    "1742-6": "ALT (alanine aminotransferase)",
    "1920-8": "AST (aspartate aminotransferase)",
    "6768-6": "ALP (alkaline phosphatase)",
    "33914-3": "eGFR",
}


@dataclass(frozen=True)
class AnalysisConfig:
    n_trees: int = 64
    max_samples: int = 256
    score_threshold: float = 0.60
    iqr_multiplier: float = 1.5
    mad_threshold: float = 3.5
    min_observations: int = MINIMUM_OBSERVATIONS
    min_patients: int = MINIMUM_PATIENTS
    random_seed: int = 42
    histogram_bins: int = 12


DEFAULT_CONFIG = AnalysisConfig()

_cache_lock = threading.Lock()
_cache: dict[str, dict[str, Any]] = {}


def _c_factor(n: int) -> float:
    """Average path length of unsuccessful search in a BST of size n."""
    if n <= 1:
        return 0.0
    if n == 2:
        return 1.0
    return 2.0 * (math.log(n - 1.0) + EULER_GAMMA) - (2.0 * (n - 1.0) / n)


class _IsolationTree:
    """Compact 1D isolation tree stored as flat split thresholds."""

    __slots__ = ("split_values", "left", "right", "leaf_size", "max_depth")

    def __init__(self, values: np.ndarray, rng: np.random.Generator, max_depth: int):
        self.split_values: list[float] = []
        self.left: list[int] = []
        self.right: list[int] = []
        self.leaf_size: list[int] = []
        self.max_depth = max_depth
        self._build(values, rng, 0)

    def _build(self, values: np.ndarray, rng: np.random.Generator, depth: int) -> int:
        node_id = len(self.split_values)
        n = int(values.size)
        vmin = float(values.min()) if n > 0 else 0.0
        vmax = float(values.max()) if n > 0 else 0.0
        if depth >= self.max_depth or n <= 1 or vmin == vmax:
            self.split_values.append(math.nan)
            self.left.append(-1)
            self.right.append(-1)
            self.leaf_size.append(n)
            return node_id
        split = float(rng.uniform(vmin, vmax))
        left_vals = values[values < split]
        right_vals = values[values >= split]
        if left_vals.size == 0 or right_vals.size == 0:
            self.split_values.append(math.nan)
            self.left.append(-1)
            self.right.append(-1)
            self.leaf_size.append(n)
            return node_id
        self.split_values.append(split)
        self.left.append(-1)
        self.right.append(-1)
        self.leaf_size.append(0)
        l_id = self._build(left_vals, rng, depth + 1)
        r_id = self._build(right_vals, rng, depth + 1)
        self.left[node_id] = l_id
        self.right[node_id] = r_id
        return node_id

    def path_lengths(self, values: np.ndarray) -> np.ndarray:
        """Vectorized path length evaluation for 1D float array."""
        split_arr = np.asarray(self.split_values, dtype=np.float64)
        left_arr = np.asarray(self.left, dtype=np.int32)
        right_arr = np.asarray(self.right, dtype=np.int32)
        leaf_arr = np.asarray(self.leaf_size, dtype=np.int32)

        # Precompute c(leaf_size) per node for fast lookup.
        c_arr = np.array([_c_factor(int(sz)) for sz in leaf_arr], dtype=np.float64)

        node = np.zeros(values.shape[0], dtype=np.int32)
        depth = np.zeros(values.shape[0], dtype=np.float64)
        active = np.ones(values.shape[0], dtype=bool)
        if left_arr[0] == -1:
            return np.full(values.shape[0], c_arr[0], dtype=np.float64)

        while active.any():
            idx = np.flatnonzero(active)
            cur = node[idx]
            is_leaf = left_arr[cur] == -1
            if is_leaf.any():
                leaf_idx = idx[is_leaf]
                depth[leaf_idx] += c_arr[cur[is_leaf]]
                active[leaf_idx] = False
            internal = ~is_leaf
            if internal.any():
                int_idx = idx[internal]
                cur_int = cur[internal]
                go_left = values[int_idx] < split_arr[cur_int]
                node[int_idx] = np.where(go_left, left_arr[cur_int], right_arr[cur_int])
                depth[int_idx] += 1.0
        return depth


def isolation_forest_scores(values: np.ndarray, config: AnalysisConfig = DEFAULT_CONFIG) -> np.ndarray:
    """Compute deterministic 1D Isolation Forest anomaly scores in [0, 1]."""
    arr = np.asarray(values, dtype=np.float64)
    n = int(arr.shape[0])
    if n < 2:
        return np.zeros(n, dtype=np.float64)
    subsample_size = min(config.max_samples, n)
    c_norm = _c_factor(subsample_size)
    if c_norm <= 0.0:
        return np.zeros(n, dtype=np.float64)
    max_depth = max(1, math.ceil(math.log2(subsample_size)))
    rng = np.random.default_rng(config.random_seed)

    # Evaluate in chunks to keep peak memory small for very large lab groups.
    total_paths = np.zeros(n, dtype=np.float64)
    trees: list[_IsolationTree] = []
    for _ in range(config.n_trees):
        if n > subsample_size:
            sample_idx = rng.choice(n, size=subsample_size, replace=False)
            sample = arr[sample_idx]
        else:
            sample = arr
        trees.append(_IsolationTree(sample, rng, max_depth))

    chunk_size = 20000
    for start in range(0, n, chunk_size):
        end = min(start + chunk_size, n)
        chunk = arr[start:end]
        acc = np.zeros(chunk.shape[0], dtype=np.float64)
        for tree in trees:
            acc += tree.path_lengths(chunk)
        total_paths[start:end] = acc / config.n_trees

    return np.power(2.0, -total_paths / c_norm)


def iqr_flags(values: np.ndarray, multiplier: float = 1.5) -> tuple[np.ndarray, dict[str, float] | None]:
    """Return boolean Tukey IQR outlier mask and fence metadata, or None if IQR==0."""
    q1, q3 = np.percentile(values, [25.0, 75.0])
    iqr = float(q3 - q1)
    if iqr <= 0.0:
        return np.zeros(values.shape[0], dtype=bool), None
    lower = float(q1 - multiplier * iqr)
    upper = float(q3 + multiplier * iqr)
    mask = (values < lower) | (values > upper)
    return mask, {"q1": round(float(q1), 4), "q3": round(float(q3), 4),
                  "iqr": round(iqr, 4), "lower_fence": round(lower, 4), "upper_fence": round(upper, 4)}


def mad_flags(values: np.ndarray, threshold: float = 3.5) -> tuple[np.ndarray, dict[str, float] | None]:
    """Return boolean Modified Z-score (MAD) mask and stats, or None if MAD==0."""
    med = float(np.median(values))
    mad = float(np.median(np.abs(values - med)))
    if mad <= 0.0:
        return np.zeros(values.shape[0], dtype=bool), None
    mod_z = 0.6745 * (values - med) / mad
    mask = np.abs(mod_z) > threshold
    return mask, {"median": round(med, 4), "mad": round(mad, 4), "threshold": threshold}


def _safe_count(
    mask: np.ndarray,
    patient_codes: np.ndarray | None,
    total_obs: int,
) -> dict[str, Any]:
    """Suppress counts < MINIMUM_CELL (obs or distinct patients) or leaky complements."""
    obs_count = int(mask.sum())
    if obs_count < MINIMUM_CELL:
        return {"count": None, "pct": None, "suppressed": True}
    comp_obs = total_obs - obs_count
    if comp_obs < MINIMUM_CELL:
        return {"count": None, "pct": None, "suppressed": True}
    if patient_codes is not None:
        pat_count = int(np.unique(patient_codes[mask]).size)
        comp_pat = int(np.unique(patient_codes[~mask]).size)
        if pat_count < MINIMUM_CELL or comp_pat < MINIMUM_CELL:
            return {"count": None, "pct": None, "suppressed": True}
    return {"count": obs_count, "pct": round(100.0 * obs_count / total_obs, 2), "suppressed": False}


def _safe_histogram(
    values: np.ndarray,
    patient_codes: np.ndarray | None,
    bins: int,
) -> list[dict[str, Any]]:
    """Aggregate histogram with distinct-patient and secondary cell suppression."""
    vmin, vmax = float(values.min()), float(values.max())
    if vmin == vmax:
        return []
    edges = np.linspace(vmin, vmax, bins + 1)
    # Assign each value to bin 0..bins-1 (matching np.histogram right-inclusive last bin).
    bin_idx = np.searchsorted(edges[1:-1], values, side="right")
    out = []
    for i in range(bins):
        in_bin = bin_idx == i
        obs_cnt = int(in_bin.sum())
        if obs_cnt == 0:
            suppressed = False
        elif obs_cnt < MINIMUM_CELL:
            suppressed = True
        elif patient_codes is not None and int(np.unique(patient_codes[in_bin]).size) < MINIMUM_CELL:
            suppressed = True
        else:
            suppressed = False
        out.append({
            "low": round(float(edges[i]), 3),
            "high": round(float(edges[i + 1]), 3),
            "count": None if suppressed else obs_cnt,
            "suppressed": suppressed,
        })

    # Secondary suppression: if exactly 1 bin is suppressed, total - sum(other bins)
    # would reconstruct it. Suppress the smallest non-empty published bin too.
    suppressed_count = sum(1 for b in out if b["suppressed"])
    if suppressed_count == 1:
        candidates = [(b["count"], idx) for idx, b in enumerate(out) if not b["suppressed"] and (b["count"] or 0) > 0]
        if candidates:
            _, target_idx = min(candidates)
            out[target_idx]["count"] = None
            out[target_idx]["suppressed"] = True
    return out


def analyze_values(
    raw_values: np.ndarray,
    config: AnalysisConfig = DEFAULT_CONFIG,
    patient_ids: np.ndarray | None = None,
) -> dict[str, Any]:
    """Analyze a single compatible 1D measurement distribution.

    Returns safe aggregate statistics and agreement metrics only.
    Never returns individual anomaly scores or raw observations.
    """
    arr = np.asarray(raw_values, dtype=np.float64)
    finite_mask = np.isfinite(arr)
    nonfinite_removed = int((~finite_mask).sum())
    values = arr[finite_mask]
    n = int(values.size)

    patient_codes: np.ndarray | None = None
    if patient_ids is not None:
        pids_filtered = np.asarray(patient_ids)[finite_mask]
        _, patient_codes = np.unique(pids_filtered, return_inverse=True)
        distinct_patients = int(patient_codes.max()) + 1 if n > 0 else 0
        if distinct_patients < config.min_patients:
            return {
                "status": "skipped_insufficient_sample",
                "numeric_count": n,
                "nonfinite_removed": nonfinite_removed,
            }

    if n < config.min_observations:
        return {"status": "skipped_insufficient_sample", "numeric_count": n, "nonfinite_removed": nonfinite_removed}

    vmin, vmax = float(values.min()), float(values.max())
    if vmin == vmax:
        return {
            "status": "skipped_constant",
            "numeric_count": n,
            "nonfinite_removed": nonfinite_removed,
            "summary": {"min": round(vmin, 4), "median": round(vmin, 4), "max": round(vmax, 4)},
        }

    t_stat0 = time.perf_counter()
    iqr_mask, iqr_meta = iqr_flags(values, config.iqr_multiplier)
    mad_mask, mad_meta = mad_flags(values, config.mad_threshold)
    stat_ms = (time.perf_counter() - t_stat0) * 1000.0

    t_ml0 = time.perf_counter()
    scores = isolation_forest_scores(values, config)
    ml_mask = scores >= config.score_threshold
    ml_ms = (time.perf_counter() - t_ml0) * 1000.0

    stat_any = iqr_mask | mad_mask
    consensus = ml_mask & stat_any
    ml_only = ml_mask & ~stat_any
    stat_only = stat_any & ~ml_mask

    if_flagged = _safe_count(ml_mask, patient_codes, n)
    cons_flagged = _safe_count(consensus, patient_codes, n)
    if_only_flagged = _safe_count(ml_only, patient_codes, n)
    stat_only_flagged = _safe_count(stat_only, patient_codes, n)

    # Prevent complementary reconstruction: if_flagged == consensus + iforest_only.
    if not if_flagged["suppressed"] and (cons_flagged["suppressed"] != if_only_flagged["suppressed"]):
        cons_flagged = {"count": None, "pct": None, "suppressed": True}
        if_only_flagged = {"count": None, "pct": None, "suppressed": True}

    q1, med, q3 = np.percentile(values, [25.0, 50.0, 75.0])
    return {
        "status": "analyzed",
        "numeric_count": n,
        "nonfinite_removed": nonfinite_removed,
        "summary": {
            "min": round(vmin, 4),
            "q1": round(float(q1), 4),
            "median": round(float(med), 4),
            "q3": round(float(q3), 4),
            "max": round(vmax, 4),
            "mean": round(float(values.mean()), 4),
            "std": round(float(values.std()), 4),
        },
        "methods": {
            "isolation_forest": {
                "applicable": True,
                "score_threshold": config.score_threshold,
                "flagged": if_flagged,
            },
            "iqr": {
                "applicable": iqr_meta is not None,
                "fence": iqr_meta,
                "flagged": _safe_count(iqr_mask, patient_codes, n) if iqr_meta is not None else None,
            },
            "mad": {
                "applicable": mad_meta is not None,
                "stats": mad_meta,
                "flagged": _safe_count(mad_mask, patient_codes, n) if mad_meta is not None else None,
            },
        },
        "agreement": {
            "consensus": cons_flagged,
            "iforest_only": if_only_flagged,
            "stat_only": stat_only_flagged,
        },
        "histogram": _safe_histogram(values, patient_codes, config.histogram_bins),
        "runtime_ms": {"isolation_forest": round(ml_ms, 2), "statistical": round(stat_ms, 2)},
    }


def analyze_database(
    db,
    config: AnalysisConfig = DEFAULT_CONFIG,
    max_groups: int | None = None,
) -> dict[str, Any]:
    """Run aggregate-only anomaly analysis across eligible (code, unit) groups in DuckDB."""
    run_id, dates_shifted = db.execute("SELECT run_id, dates_shifted FROM build_metadata").fetchone()
    tracemalloc.start()
    t0 = time.perf_counter()

    group_rows = db.execute("""
        SELECT code, coalesce(units, '') AS unit,
               count(*) AS total_rows,
               count(TRY_CAST(value AS DOUBLE)) AS numeric_rows,
               count(DISTINCT patient) AS patient_count
        FROM observations
        WHERE value IS NOT NULL
        GROUP BY 1, 2
        ORDER BY numeric_rows DESC, code, unit
    """).fetchall()

    mixed_codes = {
        r[0] for r in db.execute("""
            SELECT code FROM observations
            WHERE TRY_CAST(value AS DOUBLE) IS NOT NULL
            GROUP BY 1 HAVING count(DISTINCT coalesce(units, '')) > 1
        """).fetchall()
    }

    groups_out: list[dict[str, Any]] = []
    skipped_insufficient = 0
    skipped_constant = 0
    total_analyzed_rows = 0
    total_stat_ms = 0.0
    total_ml_ms = 0.0

    eligible_seen = 0
    for code, unit, total_rows, numeric_rows, patient_count in group_rows:
        if numeric_rows < config.min_observations or patient_count < config.min_patients:
            skipped_insufficient += 1
            continue
        if max_groups is not None and eligible_seen >= max_groups:
            break
        eligible_seen += 1

        # Reliable cross-version fetch of values + patient keys (encoded, never returned).
        fetched = db.execute(
            "SELECT TRY_CAST(value AS DOUBLE), patient FROM observations "
            "WHERE code = ? AND coalesce(units, '') = ? AND TRY_CAST(value AS DOUBLE) IS NOT NULL",
            [code, unit],
        ).fetchall()
        vals = np.fromiter((r[0] for r in fetched), dtype=np.float64, count=len(fetched))
        pids = np.array([r[1] for r in fetched], dtype=object)

        result = analyze_values(vals, config=config, patient_ids=pids)
        if result["status"] == "skipped_constant":
            skipped_constant += 1
            continue
        if result["status"] == "skipped_insufficient_sample":
            skipped_insufficient += 1
            continue

        total_analyzed_rows += int(result["numeric_count"])
        total_ml_ms += result["runtime_ms"]["isolation_forest"]
        total_stat_ms += result["runtime_ms"]["statistical"]

        safe_unit = unit if unit in PUBLIC_UNITS else "other"
        groups_out.append({
            "code": code,
            "label": KNOWN_LAB_LABELS.get(code, code),
            "unit": safe_unit,
            "mixed_unit_code": code in mixed_codes,
            "patient_count": int(patient_count),
            "total_rows": int(total_rows),
            **result,
        })

    # Sort primarily by Isolation Forest flagged percentage descending (suppressed last).
    groups_out.sort(
        key=lambda g: (
            g["methods"]["isolation_forest"]["flagged"]["pct"] is not None,
            g["methods"]["isolation_forest"]["flagged"]["pct"] or 0.0,
            g["numeric_count"],
        ),
        reverse=True,
    )

    elapsed_s = time.perf_counter() - t0
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    ru_maxrss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    rss_bytes = ru_maxrss if platform.system() == "Darwin" else ru_maxrss * 1024

    report = {
        "analysis_run_id": uuid.uuid4().hex[:16],
        "dataset_run_id": run_id,
        "dates_shifted": bool(dates_shifted),
        "config_version": CONFIG_VERSION,
        "advisory_only": True,
        "records_modified": 0,
        "model": {
            "primary_algorithm": "Isolation Forest (pure NumPy, Liu et al. 2008)",
            "baselines": ["Tukey IQR fence (1.5x IQR)", "Modified Z-score (MAD, |M| > 3.5)"],
            "n_trees": config.n_trees,
            "max_samples": config.max_samples,
            "score_threshold": config.score_threshold,
            "random_seed": config.random_seed,
            "min_observations": config.min_observations,
            "min_patients": config.min_patients,
        },
        "overview": {
            "groups_analyzed": len(groups_out),
            "groups_skipped_insufficient": skipped_insufficient,
            "groups_skipped_constant": skipped_constant,
            "observations_analyzed": total_analyzed_rows,
            "runtime_seconds": round(elapsed_s, 3),
            "ml_runtime_ms": round(total_ml_ms, 2),
            "statistical_runtime_ms": round(total_stat_ms, 2),
            "peak_python_memory_mib": round(peak_bytes / (1024 * 1024), 2),
            "process_peak_rss_mib": round(rss_bytes / (1024 * 1024), 2),
        },
        "notice": (
            "A statistically unusual clinical measurement is not necessarily incorrect. "
            "Anomalies may reflect genuine medical conditions, natural biological variation, "
            "unit inconsistencies, or data-entry issues. No records were deleted or altered."
        ),
        "groups": groups_out,
    }
    return report


def get_cached_analysis(dataset_run_id: str) -> dict[str, Any] | None:
    """Return cached analysis only if it matches the active dataset run and config."""
    key = f"{dataset_run_id}:{CONFIG_VERSION}"
    with _cache_lock:
        return _cache.get(key)


def store_cached_analysis(report: dict[str, Any]) -> None:
    """Store aggregate analysis keyed by dataset_run_id and config version."""
    key = f"{report['dataset_run_id']}:{report['config_version']}"
    with _cache_lock:
        # Evict stale runs so memory stays bounded.
        _cache.clear()
        _cache[key] = report


def clear_cache() -> None:
    with _cache_lock:
        _cache.clear()
