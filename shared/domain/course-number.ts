/**
 * Technion course numbers: the 6-digit display form ("234114") and the 8-digit
 * SAP form ("02340114"). The 8-digit form inserts a 0 before each 3-digit half:
 * 0 234 0 114.
 */

const SIX = /^\d{6}$/;
const EIGHT = /^\d{8}$/;

export function sapToDisplay(sap: string): string | null {
  if (!EIGHT.test(sap)) return null;
  return sap.slice(1, 4) + sap.slice(5, 8);
}

export function displayToSap(display: string): string | null {
  if (!SIX.test(display)) return null;
  return `0${display.slice(0, 3)}0${display.slice(3)}`;
}

/** Normalizes either form to the 6-digit display form. */
export function normalizeCourseNumber(value: string): string | null {
  const digits = value.trim();
  if (SIX.test(digits)) return digits;
  if (EIGHT.test(digits)) return sapToDisplay(digits);
  return null;
}

/**
 * Finds the first course number in free text (a Moodle CATEGORIES value or a
 * SUMMARY). Digits must not touch other digits, so "2341145" doesn't match.
 */
export function extractCourseNumber(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = /(?<!\d)(\d{8}|\d{6})(?!\d)/.exec(text);
  if (!match?.[1]) return null;
  return normalizeCourseNumber(match[1]);
}

/** CS courses (PRD A7: show the GR++ step only for 234xxx / 236xxx). */
export function isCsCourse(number: string): boolean {
  return number.startsWith("234") || number.startsWith("236");
}
