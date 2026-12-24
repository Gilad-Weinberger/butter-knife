/**
 * The Technion faculties a student can pick (onboarding, Settings → Account), as listed in the
 * course catalog. Names are the `faculties.*` messages. Stored in profiles.faculties, whose check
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

/** A student can study in more than one: a joint or a double degree. */
export const MAX_FACULTIES = 3;

/**
 * The student's faculties, in the order picked. Empty: not picked yet. `faculty` is the older
 * single column, still written as the first choice; when it isn't in the list, older code changed
 * it on its own and it wins.
 */
export function readFaculties(list: readonly string[], faculty: string | null): Faculty[] {
  const values = faculty && !list.includes(faculty) ? [faculty] : list;
  return [...new Set(values)].filter((v): v is Faculty => (FACULTIES as readonly string[]).includes(v)).slice(0, MAX_FACULTIES);
}

/** Ticks or unticks a faculty. A tick over the limit changes nothing. */
export function toggleFaculty(list: readonly Faculty[], id: Faculty): Faculty[] {
  if (list.includes(id)) return list.filter((f) => f !== id);
  return list.length < MAX_FACULTIES ? [...list, id] : [...list];
}
