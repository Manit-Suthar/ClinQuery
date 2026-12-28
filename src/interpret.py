"""Deterministic parser for whole, supported research clauses."""
import re

DIAGNOSES = {"type 2 diabetes": "44054006", "prediabetes": "15777000"}
COMPARISONS = {"above": ">", "greater than": ">", "over": ">", "at least": ">=", "below": "<",
               "at most": "<=", "equal to": "="}


def normalized(question):
    return " ".join(question.casefold().strip().rstrip("?.").split())


def guidance(question, understood):
    """Return only reviewed messages. Never echo unsupported input."""
    text = normalized(question)
    if understood:
        if "type prediabetes" in text:
            return "Did you mean a recorded diagnosis of prediabetes? This does not infer a diagnosis from HbA1c. Run the query to confirm."
        if "take metformin" in text:
            return "Do you mean patients ever prescribed metformin? Prescriptions cannot confirm current use."
        return "Check the criteria, then run the query to confirm."
    if "prediabetes" in text and "hba1c" in text:
        return "Do you mean a recorded prediabetes diagnosis or a lab threshold? For both, try “Count patients with prediabetes who had HbA1c above 6%.”"
    if "diabetes" in text and not any(term in text for term in DIAGNOSES):
        return "Which diagnosis do you mean? Choose type 2 diabetes or prediabetes."
    if "hba1c" in text and "%" not in text:
        return "What HbA1c threshold and unit do you mean? Try “Count patients with HbA1c above 6%.”"
    if re.search(r"\b(currently|still taking|taking|today)\b", text):
        return "Current use cannot be verified. Try “How many patients were prescribed metformin?”"
    if "feel better" in text:
        return "Feeling better is not a recorded outcome here. Try a measurable result such as HbA1c below 6%."
    if re.search(r"\b(without|except|excluding|never|not)\b", text):
        return "The offline interpreter cannot apply exclusions. Ask for a recorded diagnosis or prescription instead."
    if re.search(r"\b(before|since|during|last|between|in 20[0-9]{2})\b", text):
        return "That time period is unsupported. Try “Count patients with HbA1c above 6% within 90 days after starting metformin.”"
    if re.search(r"\b(hypertension|asthma|cancer|insulin)\b", text):
        return "That diagnosis or medication is outside the offline vocabulary. Search the clinical catalog in the manual builder."
    if any(term in text for term in (*DIAGNOSES, "metformin", "hba1c")):
        return "I could not apply every condition. Use the manual filters or try “Count patients with type 2 diabetes.”"
    return "Which diagnosis, prescription or lab result should I count? Try “How many patients have prediabetes?”"


def interpret(question):
    text = normalized(question)
    if re.fullmatch(
        r"(?:how many|count) patients aged 18 or (?:over|older) when they started metformin, "
        r"with type 2 diabetes, (?:who )?had (?:at least one )?hba1c above 5\.7% after their first metformin date",
        text,
    ):
        return dict(diagnosis_code="44054006", drug_name="metformin", min_age_at_drug=18,
                    lab_code="4548-4", lab_unit="%", lab_operator=">", lab_value="5.7",
                    require_lab_after_drug=True)
    prefix = re.fullmatch(r"(?:how many|count|find|number of) (?:unique )?patients (.+)", text)
    if not prefix:
        return None
    rest = prefix[1]
    if rest in {"have type prediabetes", "with type prediabetes"}:
        return {"diagnosis_code": DIAGNOSES["prediabetes"]}
    if rest in {"take metformin", "who take metformin"}:
        return {"drug_name": "metformin"}
    definition = {}
    terms = "type 2 diabetes|prediabetes"
    diagnosis = re.match(rf"(?:with|have|who have|diagnosed with|were diagnosed with) ({terms})(?: (and|or) ({terms}))?(?= |$)", rest)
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
        r"(?:(?:who )?(?:had|have) (?:an? )?|with (?:an? )?)?(?:at least ([1-9][0-9]{0,2}|one|two|three) )?hba1c"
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
