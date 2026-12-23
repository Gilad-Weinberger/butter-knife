import { TZDate } from "@date-fns/tz";
import { z } from "zod";
import { dateOnlyDeadline, jerusalemTime, startOfJerusalemDay, TZ } from "@/shared/domain/time";
import { AppError } from "../http/errors";
import { PAGE_SIZE } from "./limits";

/** Shapes data for Claude: Israel time, plain text and short pages. */

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

/** "2026-12-28T18:00:00+02:00": Israel wall-clock time with its offset. */
export function israelTime(value: string | Date): string {
  return new TZDate(new Date(value).getTime(), TZ).toISOString().replace(/\.\d{3}/, "");
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/;
const OFFSET_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function realDate(value: string): boolean {
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value.slice(0, 10);
}

const validTime = (v: string) => realDate(v) && (OFFSET_RE.test(v) ? !Number.isNaN(Date.parse(v)) : LOCAL_RE.test(v) && Number(v.slice(11, 13)) < 24 && Number(v.slice(14, 16)) < 60);
const validDate = (v: string) => DATE_RE.test(v) && realDate(v);

export const TimeInput = z.string().max(40).refine(validTime, "Use an Israel local time like 2026-12-28T18:00, or a time with an offset");
export const DateOrTimeInput = z.string().max(40).refine((v) => validDate(v) || validTime(v), "Use a date like 2026-12-28 or a time like 2026-12-28T18:00");

/** A time without an offset is Israel time. A date alone is the start of that day, or 23:59 for a deadline or a range end. */
export function toInstant(value: string, dateMeans: "start" | "end" = "start"): Date {
  if (DATE_RE.test(value)) {
    const end = dateOnlyDeadline(value);
    return dateMeans === "end" ? end : startOfJerusalemDay(end);
  }
  const m = LOCAL_RE.exec(value);
  if (!m) return new Date(value);
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  return jerusalemTime(y, mo - 1, d, h, mi);
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** Control characters Postgres rejects or nobody can see; tabs and line breaks stay. */
export function cleanText(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n[shortened: open it in Cheesefork++ for the rest]`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Readable text from a stored description. The result is only ever shown as text, never as HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>|<\/(?:p|div|li|tr|h[1-6]|ul|ol|table|pre|blockquote)\s*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all: string, dec?: string, hex?: string, name?: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : parseInt(hex ?? "", 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type NoteNode = { type?: string; text?: string; attrs?: Record<string, unknown> | null; content?: NoteNode[] };
const INLINE = new Set(["text", "inlineMath", "hardBreak"]);

/** Notes (Tiptap JSON) as plain text. */
export function notesToText(doc: unknown): string {
  const walk = (n: NoteNode): string => {
    if (n.type === "text") return n.text ?? "";
    if (n.type === "hardBreak") return "\n";
    if (n.type === "inlineMath" || n.type === "blockMath") return `$${String(n.attrs?.latex ?? "")}$`;
    const children = n.content ?? [];
    const inner = children.map(walk).join(children.every((c) => INLINE.has(c.type ?? "")) ? "" : "\n");
    if (n.type === "taskItem") return `${n.attrs?.checked ? "[x]" : "[ ]"} ${inner}`;
    return n.type === "listItem" ? `- ${inner}` : inner;
  };
  return doc && typeof doc === "object" ? walk(doc as NoteNode).trim() : "";
}

/** The same notes with the text added as new paragraphs at the end. Nothing already there changes. */
export function appendToNotes(doc: unknown, text: string): { type: "doc"; content: unknown[] } {
  const existing = doc && typeof doc === "object" && Array.isArray((doc as NoteNode).content) ? (doc as { content: unknown[] }).content : [];
  const lines = cleanText(text).trim().split("\n");
  const added = lines.map((line) => (line.trim() ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" }));
  return { type: "doc", content: [...existing, ...added] };
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

export function page<T>(all: readonly T[], offset: number): { items: T[]; total: number; nextOffset?: number } {
  const items = all.slice(offset, offset + PAGE_SIZE);
  const next = offset + PAGE_SIZE;
  return { items, total: all.length, ...(next < all.length ? { nextOffset: next } : {}) };
}

/** The service speaks in field names; Claude gets one readable sentence. */
export function errorText(e: AppError): string {
  const retry = (e.details as { retryAfter?: number } | undefined)?.retryAfter;
  switch (e.code) {
    case "rate_limited":
      return retry === undefined
        ? "The student's limit for changes from connected apps is reached. Stop, tell them, and try again later."
        : `The student's limit for connected apps is reached. Stop and tell them; it resets in about ${retry < 120 ? `${retry} seconds` : `${Math.ceil(retry / 60)} minutes`}.`;
    case "version_conflict":
      return "This item changed at the same moment. Read it again, then retry once.";
    case "maintenance":
      return "Cheesefork++ is temporarily unavailable to connected apps. Try again later.";
    case "internal":
    case "upstream_error":
      return "Something went wrong in Cheesefork++. Nothing more is known; try again later.";
    default:
      return e.message;
  }
}
