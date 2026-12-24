/**
 * Submitting homework to Moodle from our site (docs/adr/0007). Off: the submit part and its API
 * routes say "Open in Moodle" instead, and nothing can be sent. Seeing an assignment's files doesn't
 * depend on it. Turning it off also means changing the legal pages.
 */
export const MOODLE_SUBMIT_ENABLED: boolean = true;
