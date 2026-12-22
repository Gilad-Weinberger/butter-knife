/**
 * The Technion faculties a student can pick (onboarding, Settings → Account), as listed in the
 * course catalog. Names are the `faculties.*` messages. Stored in profiles.faculty, whose check
 * only asks for a-z and "_": adding one here needs no migration. "other" is always last.
 */
export const FACULTIES = [
  "computer_science",
  "data_decision_sciences",
  "electrical_computer_engineering",
  "mechanical_engineering",
  "aerospace_engineering",
  "civil_environmental_engineering",
  "biomedical_engineering",
  "chemical_engineering",
  "materials_science",
  "biotechnology_food",
  "mathematics",
  "physics",
  "chemistry",
  "biology",
  "medicine",
  "architecture_town_planning",
  "education_science_technology",
  "other",
] as const;
export type Faculty = (typeof FACULTIES)[number];

export function parseFaculty(value: string | null): Faculty | null {
  return FACULTIES.find((f) => f === value) ?? null;
}
