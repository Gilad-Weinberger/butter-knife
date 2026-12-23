/**
 * The legal pages' text. It lives here and not in messages/*.json, which is sent to the
 * browser on every page. Hebrew and English must have the same structure: npm run check:i18n.
 *
 * Text may use **bold** and [links](/path). "Cheesefork++" is kept left-to-right by the page.
 */
export const LEGAL_DOCS = ["privacy", "terms", "integrity"] as const;
export type LegalDoc = (typeof LEGAL_DOCS)[number];

export type LegalIcon =
  | "ban" | "bot" | "calendar" | "check" | "clock" | "code" | "cookie" | "database"
  | "eye" | "file" | "globe" | "graduation" | "handshake" | "key" | "landmark" | "link" | "lock" | "log-in"
  | "mail" | "pencil" | "puzzle" | "refresh" | "scale" | "shield" | "sliders" | "trash" | "user" | "users" | "warning";

export type LegalBlock =
  | { p: string }
  | { ul: string[] }
  /** Each row has as many cells as `head`; the first is the row's name. */
  | { table: { head: string[]; rows: string[][] } }
  | { note: string; tone: "info" | "warn" }
  /** The operators' names and address, from shared/legal.ts. */
  | { contact: true };

export interface LegalSection {
  /** The address of the section (/privacy#ai): other pages link to it, so don't rename it. */
  id: string;
  icon: LegalIcon;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalText {
  intro: string;
  short: { icon: LegalIcon; text: string }[];
  sections: LegalSection[];
}
