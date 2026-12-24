/** The companion extension's IDs (docs/adr/0004), used by the page bridge. */

/** The ID of the unpacked (local) build, pinned by the manifest key in extension/lib/config.ts. */
export const LOCAL_EXTENSION_ID = "ilidipjekbndnjeodfdabdailikhdlhf";

/** IDs from NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_ID (comma separated, e.g. the Chrome Web Store ID). */
function envIds(): string[] {
  return (process.env.NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-p]{32}$/.test(s));
}

/**
 * Every extension ID the page talks to: the configured ones plus the local build's, so a
 * developer's unpacked copy keeps working.
 */
export const EXTENSION_IDS: readonly string[] = [...new Set([...envIds(), LOCAL_EXTENSION_ID])];
