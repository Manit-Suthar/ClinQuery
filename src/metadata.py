"""Clinical metadata eligible for publication by the aggregate API."""

CODE_PATTERNS = {
    "conditions": r"[0-9]{6,18}",
    "medications": r"[0-9]{1,10}",
    "observations": r"[0-9]{1,8}-[0-9]|[0-9]{6,18}|DALY|QALY|QOLS",
}

# Only reviewed measurement labels are offered in the catalog or echoed to callers.
PUBLIC_UNITS = frozenset("""
% a kg cm Cel mm[Hg] /min mg/dL mmol/L mg/L g/dL mL/min U/L [iU]/L
[IU]/L ng/mL fL pg g/L mL L {score} {count} {cells}/uL 10*3/uL
10*6/uL kg/m2 mg umol/L mm s d h mL/min/{1.73_m2} ug/L nmol/L
m[IU]/L ug/dL kPa m2 /uL mmol/mol [pH] mol/L g/mL ng/dL
K/uL kU/L ng/dl null pH units {T-score}
{#} {z-score} {percentile} {nominal} {presence} {ratio} ratio
pg/mL mg/g mg/mL ug/mL mIU/L IU/L [lb_av] [in_i] [degF]
""".split()) | {""}
