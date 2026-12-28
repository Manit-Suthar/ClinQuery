"""Deterministic parser for whole, supported research clauses."""
import re

DIAGNOSES = {"type 2 diabetes": "44054006", "prediabetes": "15777000"}
COMPARISONS = {"above": ">", "greater than": ">", "over": ">", "at least": ">=", "below": "<",
               "at most": "<=", "equal to": "="}


def interpret(question):
    text = " ".join(question.casefold().strip().rstrip("?.").split())
    if re.fullmatch(
        r"(?:how many|count) patients aged 18 or (?:over|older) when they started metformin, "
        r"with type 2 diabetes, (?:who )?had (?:at least one )?hba1c above 5\.7% after their first metformin date",
        text,
    ):
        return dict(diagnosis_code="44054006", drug_name="metformin", min_age_at_drug=18,
                    lab_code="4548-4", lab_unit="%", lab_operator=">", lab_value="5.7",
                    require_lab_after_drug=True)
    prefix = re.fullmatch(r"(?:how many|count|find) (?:unique )?patients (.+)", text)
    if not prefix:
        return None
    rest = prefix[1]
    definition = {}
    terms = "type 2 diabetes|prediabetes"
    diagnosis = re.match(rf"(?:with|have|who have) ({terms})(?: (and|or) ({terms}))?(?= |$)", rest)
    if diagnosis:
        definition["diagnosis_code"] = DIAGNOSES[diagnosis[1]]
        if diagnosis[3]:
            definition["diagnosis_codes"] = [definition.pop("diagnosis_code"), DIAGNOSES[diagnosis[3]]]
            definition["diagnosis_mode"] = "all" if diagnosis[2] == "and" else "any"
        rest = rest[diagnosis.end():].strip()

    rest = re.sub(r"^(?:who )?were prescribed metformin\b", "started metformin", rest)
    older = re.fullmatch(r"(?:who )?started metformin after age ([0-9]{1,3})", rest)
    if older:
        # Ages in this dataset are completed years.
        return dict(definition, drug_name="metformin", min_age_at_drug=int(older[1]) + 1)

    medication = re.match(r"(?:who )?started metformin(?: (?:at age|after turning) ([0-9]{1,3})(?: or older)?)?(?= |$)", rest)
    if medication:
        definition["drug_name"] = "metformin"
        if medication[1]:
            definition["min_age_at_drug"] = int(medication[1])
        rest = rest[medication.end():].strip()
        if rest.startswith("and had "):
            rest = rest.removeprefix("and ")

    lab = re.fullmatch(
        r"(?:(?:who )?had |with )?(?:at least ([1-9][0-9]{0,2}|one|two|three) )?hba1c"
        r"(?: (?:observations|results))? (?:of )?(above|greater than|over|at least|below|at most|equal to) "
        r"([0-9]{1,3}(?:\.[0-9]{1,24})?) ?%"
        r"(?: (?:within ([1-9][0-9]{0,4}) days )?after (?:starting|first starting) metformin)?",
        rest,
    )
    if lab:
        definition.update(lab_code="4548-4", lab_unit="%", lab_operator=COMPARISONS[lab[2]],
                          lab_value=lab[3])
        if lab[1]:
            definition["min_observations"] = int({"one": 1, "two": 2, "three": 3}.get(lab[1], lab[1]))
        if " after " in rest:
            definition.update(drug_name="metformin", require_lab_after_drug=True)
        if lab[4]:
            definition["max_days_after_drug"] = int(lab[4])
        rest = ""

    return definition if definition and not rest else None
