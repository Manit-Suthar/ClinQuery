export const guidance = "General clinical reference · for guidance only";
export const systems = [
  [
    "SNOMED CT",
    "Identifies diagnoses across different clinical records.",
    "https://www.nlm.nih.gov/healthit/snomedct/us_edition.html",
  ],
  [
    "RxNorm",
    "Standardizes generic and branded medication names.",
    "https://www.nlm.nih.gov/research/umls/rxnorm/",
  ],
  [
    "LOINC",
    "Identifies the lab test or measurement recorded.",
    "https://loinc.org/4548-4/",
  ],
];

export const reference = {
  diagnosis_code: {
    44054006: {
      system: "SNOMED CT",
      name: "Type 2 diabetes mellitus",
      description:
        "A condition in which the body does not use insulin effectively.",
    },
    15777000: {
      system: "SNOMED CT",
      name: "Prediabetes",
      description: "Blood sugar above normal but below the diabetes range.",
    },
  },
  drug_name: {
    metformin: {
      system: "RxNorm",
      name: "Metformin",
      description:
        "An oral glucose-lowering medicine commonly used first for type 2 diabetes.",
    },
  },
  lab_code: {
    "4548-4": {
      system: "LOINC",
      name: "Hemoglobin A1c",
      description: "Reflects average blood sugar over about three months.",
    },
  },
};

export const a1c = {
  code: "4548-4",
  unit: "%",
  source: "https://diabetes.org/about-diabetes/diagnosis",
  bands: [
    { name: "Normal", label: "< 5.7%" },
    { name: "Prediabetes", label: "5.7–6.4%", start: 5.7 },
    { name: "Diabetes", label: "≥ 6.5%", start: 6.5 },
  ],
};
export const noRange =
  "No preset reference range — numeric filter applies directly";
