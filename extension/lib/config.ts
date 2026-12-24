/**
 * Build-time settings, shared by wxt.config.ts (the manifest) and the runtime code
 * (through Vite `define`), so the manifest and the sender check can never disagree.
 */

/**
 * The public key of the extension's signing key. It pins the extension ID
 * (ilidipjekbndnjeodfdabdailikhdlhf), which the web app needs in
 * NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_ID. The private key is never in the repo.
 */
export const MANIFEST_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAzgf3j3sFqw7xijSRHG4DE20FdkOsA4ZOAb+6s4q/fgv0o0bgeTX5dFzVuAjaCUngn8x2uReufx9GxJ+JIxOMN9+i4rnObd00Q7Avq8gdg2trVP4T/dZAC30Eac1ybBH1Awn20UsZn1JAkXJrf6m3uY5X5aJUQRjQ+jqlJs9ympfP8lkxSUxu0ShEGOI06lulLDsBJWUShagLpWhGJ1FO7eil0DVIOnnPN6PceRUM7wbWFi4YM4BqqLRqMGqSaa4syD+A3Ojn0jzd2RT19JgXtlSoQCV2j37MJ5Fz1AeHPU8ArmKfwi2z2gbllWQnR2qgxxSwOeFslvi+TZHdpcFGowIDAQAB";

export const DEV_ORIGINS = ["http://localhost:3000", "http://localhost:3100"];
export const FIXTURE_ORIGIN = "http://localhost:4010";

/** Exact origins allowed to talk to the extension: WXT_BUTTERKNIFE_ORIGINS (comma separated), else the dev servers. */
export function appOrigins(raw: string | undefined): string[] {
  const list = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => new URL(s).origin);
  return list.length ? [...new Set(list)] : DEV_ORIGINS;
}

/** Chrome match patterns ignore ports, so "http://localhost:3100" becomes "http://localhost/*". */
export function toMatchPattern(origin: string): string {
  const u = new URL(origin);
  return `${u.protocol}//${u.hostname}/*`;
}
