import os
import sys
import duckdb

folder = sys.argv[1]
con = duckdb.connect()

files = ["patients.csv", "conditions.csv", "medications.csv", "observations.csv"]
for f in files:
    path = os.path.join(folder, f)
    print(f"\n=== {f} ===")
    cols = con.execute(
        f"DESCRIBE SELECT * FROM read_csv_auto('{path}', all_varchar=true)"
    ).fetchall()
    print("Columns:", [c[0] for c in cols])
    total = con.execute(
        f"SELECT COUNT(*) FROM read_csv_auto('{path}', all_varchar=true)"
    ).fetchone()[0]
    distinct = con.execute(
        f"SELECT COUNT(*) FROM (SELECT DISTINCT * FROM read_csv_auto('{path}', all_varchar=true))"
    ).fetchone()[0]
    print(f"Total rows: {total:,} | Exact duplicate rows: {total - distinct:,}")

print("\n=== DIABETES (44054006) IN CONDITIONS ===")
print(
    con.execute(
        f"""
        SELECT CODE, DESCRIPTION, COUNT(*), COUNT(DISTINCT PATIENT)
        FROM read_csv_auto('{os.path.join(folder, "conditions.csv")}', all_varchar=true)
        WHERE CODE = '44054006' OR LOWER(DESCRIPTION) LIKE '%diabetes%'
        GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10
        """
    ).fetchall()
)

print("\n=== METFORMIN IN MEDICATIONS ===")
print(
    con.execute(
        f"""
        SELECT CODE, DESCRIPTION, COUNT(*)
        FROM read_csv_auto('{os.path.join(folder, "medications.csv")}', all_varchar=true)
        WHERE LOWER(DESCRIPTION) LIKE '%metformin%'
        GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 15
        """
    ).fetchall()
)

print("\n=== HbA1c (4548-4) IN OBSERVATIONS ===")
print(
    con.execute(
        f"""
        SELECT CODE, DESCRIPTION, UNITS, COUNT(*),
               MIN(TRY_CAST(VALUE AS DOUBLE)), MAX(TRY_CAST(VALUE AS DOUBLE)),
               COUNT(*) FILTER (WHERE TRY_CAST(VALUE AS DOUBLE) IS NULL) AS non_numeric
        FROM read_csv_auto('{os.path.join(folder, "observations.csv")}', all_varchar=true)
        WHERE CODE = '4548-4' OR LOWER(DESCRIPTION) LIKE '%a1c%'
        GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 10
        """
    ).fetchall()
)

print("\n=== ORPHAN CHECK (PATIENT NOT IN patients.csv) ===")
for f in ["conditions.csv", "medications.csv", "observations.csv"]:
    orphans = con.execute(
        """
        SELECT COUNT(*) FROM read_csv_auto(?, all_varchar=true) t
        WHERE NOT EXISTS (
            SELECT 1 FROM read_csv_auto(?, all_varchar=true) p WHERE p.Id = t.PATIENT
        )
        """,
        [os.path.join(folder, f), os.path.join(folder, "patients.csv")],
    ).fetchone()[0]
    print(f"{f} orphan rows: {orphans:,}")
