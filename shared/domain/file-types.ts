/**
 * The file types an assignment takes, from Moodle's own setting: ".pdf,.zip", "application/pdf" or
 * group names. Null: any type. "unknown": a group we can't check, so Moodle's own page must.
 */
const GROUPS: Record<string, readonly string[]> = {
  archive: ["7z", "bdoc", "cdoc", "ddoc", "gtar", "tgz", "gz", "gzip", "hqx", "rar", "sit", "tar", "zip"],
  document: ["doc", "docm", "docx", "dot", "epub", "odt", "ott", "oth", "pdf", "rtf"],
  spreadsheet: ["csv", "gsheet", "ods", "ots", "xls", "xlsx", "xlsm"],
  presentation: ["gslides", "odp", "otp", "pps", "ppt", "pptx", "pptm", "ppsx"],
  web_image: ["gif", "jpe", "jpeg", "jpg", "png", "svg", "svgz", "webp"],
};
const MIME: Record<string, readonly string[]> = {
  "application/pdf": ["pdf"],
  "application/zip": ["zip"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg", "jpe"],
  "text/plain": ["txt"],
};

export function allowedExtensions(setting: string): string[] | null | "unknown" {
  const tokens = setting.toLowerCase().split(/[\s,;:"']+/).filter(Boolean);
  if (tokens.length === 0 || tokens.includes("*")) return null;
  const out = new Set<string>();
  for (const token of tokens) {
    const known = GROUPS[token] ?? MIME[token];
    if (known) known.forEach((x) => out.add(`.${x}`));
    else if (/^(\*?\.)?[a-z0-9+_-]{1,12}$/.test(token) && token.includes(".")) out.add(`.${token.replace(/^\*?\./, "")}`);
    else return "unknown";
  }
  return [...out];
}

export const extensionOf = (name: string): string => /\.[^.\s/\\]+$/.exec(name)?.[0].toLowerCase() ?? "";
export const typeAllowed = (name: string, extensions: readonly string[] | null): boolean => extensions === null || extensions.includes(extensionOf(name));

/** A name Moodle will keep: no path, no control characters, not hidden. */
export const validFileName = (name: string): boolean => name.length > 0 && name.length <= 200 && !/[\p{Cc}/\\:*?"<>|]/u.test(name) && !name.startsWith(".") && name.trim() === name;
