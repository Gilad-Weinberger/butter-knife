/**
 * The companion extension's IDs (docs/adr/0004), shared by the page bridge and the server's
 * CSRF check (the extension's background sync posts to /api/v1/webwork/import itself).
 */

/** The ID of the unpacked (local) build, pinned by the manifest key in extension/lib/config.ts. */
export const LOCAL_EXTENSION_ID = "ilidipjekbndnjeodfdabdailikhdlhf";

/** IDs from NEXT_PUBLIC_CFPP_EXTENSION_ID (comma separated, e.g. the Chrome Web Store ID). */
function envIds(): string[] {
  return (process.env.NEXT_PUBLIC_CFPP_EXTENSION_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-p]{32}$/.test(s));
}

/**
 * Every extension ID the page talks to: the configured ones plus the local build's, so a
 * developer's unpacked copy keeps working.
 */
export const EXTENSION_IDS: readonly string[] = [...new Set([...envIds(), LOCAL_EXTENSION_ID])];

/**
 * Origins whose requests the server accepts like its own on extension-enabled routes. The
 * local build's key is public, so in production only the configured IDs count.
 */
export function extensionOrigins(production = process.env.NODE_ENV === "production"): string[] {
  const ids = production ? envIds() : [...EXTENSION_IDS];
  return [...new Set(ids)].map((id) => `chrome-extension://${id}`);
}
