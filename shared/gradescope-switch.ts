/**
 * Gradescope is off for now (docs/adr/0004): its terms ban tools like ours, so it waits for permission.
 * All its code stays. This one switch hides it from students, stops the syncs, refuses its API routes,
 * takes its site permission out of the extension and changes the legal pages. Turning it on again also
 * needs a new extension version in the store (Chrome asks students to accept the added permission)
 * and a new LEGAL_UPDATED date.
 */
export const GRADESCOPE_ENABLED: boolean = false;
