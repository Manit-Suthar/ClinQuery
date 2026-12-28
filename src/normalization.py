"""Reviewed per-code rules. Unsupported units remain separate."""
import json
from pathlib import Path

REGISTRY = json.loads(Path(__file__).with_name("rxnorm_registry.json").read_text(encoding="utf-8"))
VERSION = REGISTRY["version"] + "+lab1"


def ingredients(code):
    return REGISTRY["products"].get(code, {}).get("ingredients", [])


def canonical_measurement(code, unit, value):
    # LOINC 10834-0 is calculated globulin mass concentration. A dL is 0.1 L.
    if code == "10834-0" and unit == "g/dL" and value is not None:
        parts = value.as_tuple()
        return "g/L", type(value)((parts.sign, parts.digits, parts.exponent + 1))
    return unit, value
