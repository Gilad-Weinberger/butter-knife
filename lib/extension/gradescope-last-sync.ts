/** When this browser last synced Gradescope, so opening the app syncs at most every 6 hours. */
const KEY = "cfpp.gradescope.lastSync";
const EVERY_MS = 6 * 3600_000;

export function gradescopeDue(now = Date.now()): boolean {
  try {
    return now - Number(localStorage.getItem(KEY) ?? 0) >= EVERY_MS;
  } catch {
    return true;
  }
}

export function markGradescopeSynced(): void {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // storage unavailable: the next app load syncs again
  }
}

/** The course list changed, so the matching may too: sync on the next app load. */
export function forgetGradescopeSync(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
}
