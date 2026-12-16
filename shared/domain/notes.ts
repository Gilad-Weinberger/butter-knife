/**
 * Notes are stored as Tiptap/ProseMirror JSON (PRD FR-NOTES). The server accepts
 * only known node and mark types, safe link targets and a bounded size, so a
 * crafted document can't smuggle HTML or script URLs into other renderers.
 */

export const NOTES_MAX_BYTES = 200 * 1024;
const MAX_DEPTH = 40;

export const ALLOWED_NODES = new Set([
  "doc",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "blockquote",
  "codeBlock",
  "hardBreak",
  "horizontalRule",
  "inlineMath",
  "blockMath",
]);

export const ALLOWED_MARKS = new Set(["bold", "italic", "strike", "underline", "code", "link"]);

const ALLOWED_ATTRS: Record<string, ReadonlySet<string>> = {
  heading: new Set(["level", "textAlign", "dir"]),
  paragraph: new Set(["textAlign", "dir"]),
  orderedList: new Set(["start", "type"]),
  taskItem: new Set(["checked"]),
  codeBlock: new Set(["language"]),
  inlineMath: new Set(["latex"]),
  blockMath: new Set(["latex"]),
  link: new Set(["href", "target", "rel", "class"]),
};

export function isSafeHref(href: unknown): boolean {
  if (typeof href !== "string" || href.length > 2000) return false;
  try {
    const u = new URL(href, "https://x.invalid");
    return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:";
  } catch {
    return false;
  }
}

export type NotesCheck = { ok: true } | { ok: false; reason: string };

function checkAttrs(type: string, attrs: unknown): string | null {
  if (attrs === undefined || attrs === null) return null;
  if (typeof attrs !== "object" || Array.isArray(attrs)) return `bad attrs on ${type}`;
  const allowed = ALLOWED_ATTRS[type] ?? new Set<string>();
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (!allowed.has(k)) return `attr ${k} not allowed on ${type}`;
    if (typeof v === "string" && v.length > 5000) return `attr ${k} too long`;
    if (type === "link" && k === "href" && !isSafeHref(v)) return "unsafe link";
  }
  return null;
}

export function checkNotesDoc(doc: unknown): NotesCheck {
  if (doc === null) return { ok: true };
  const size = new TextEncoder().encode(JSON.stringify(doc)).byteLength;
  if (size > NOTES_MAX_BYTES) return { ok: false, reason: "too large" };
  const walk = (node: unknown, depth: number): string | null => {
    if (depth > MAX_DEPTH) return "too deep";
    if (!node || typeof node !== "object" || Array.isArray(node)) return "node is not an object";
    const n = node as Record<string, unknown>;
    if (typeof n.type !== "string" || !ALLOWED_NODES.has(n.type)) return `node ${String(n.type)} not allowed`;
    if (depth === 0 && n.type !== "doc") return "root must be doc";
    for (const key of Object.keys(n)) {
      if (!["type", "attrs", "content", "marks", "text"].includes(key)) return `key ${key} not allowed`;
    }
    const attrErr = checkAttrs(n.type, n.attrs);
    if (attrErr) return attrErr;
    if (n.text !== undefined && (typeof n.text !== "string" || n.type !== "text")) return "bad text";
    if (n.marks !== undefined) {
      if (!Array.isArray(n.marks)) return "bad marks";
      for (const m of n.marks) {
        const mk = m as Record<string, unknown>;
        if (!mk || typeof mk.type !== "string" || !ALLOWED_MARKS.has(mk.type)) return `mark ${String(mk?.type)} not allowed`;
        const err = checkAttrs(mk.type, mk.attrs);
        if (err) return err;
      }
    }
    if (n.content !== undefined) {
      if (!Array.isArray(n.content)) return "bad content";
      for (const c of n.content) {
        const err = walk(c, depth + 1);
        if (err) return err;
      }
    }
    return null;
  };
  const reason = walk(doc, 0);
  return reason ? { ok: false, reason } : { ok: true };
}
