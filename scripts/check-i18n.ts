/**
 * Fails CI when he.json and en.json don't have the same keys, or a value is empty.
 * Also checks that every ICU plural has an "other" branch, and that the Hebrew and English
 * legal pages (content/legal) have the same sections, blocks and table sizes.
 */
import { readFileSync } from "node:fs";
import { LEGAL_TEXTS } from "../content/legal";
import { LEGAL_DOCS, type LegalBlock, type LegalText } from "../content/legal/types";

type Tree = { [k: string]: string | Tree };
const load = (l: string): Tree => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"));

function flatten(t: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(t)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv);
  }
  return out;
}

const he = flatten(load("he"));
const en = flatten(load("en"));
const problems: string[] = [];
for (const k of he.keys()) if (!en.has(k)) problems.push(`missing in en: ${k}`);
for (const k of en.keys()) if (!he.has(k)) problems.push(`missing in he: ${k}`);
for (const [lang, map] of [["he", he], ["en", en]] as const) {
  for (const [k, v] of map) {
    if (!v.trim()) problems.push(`empty in ${lang}: ${k}`);
    if (/\{\w+, plural,/.test(v) && !/other \{/.test(v)) problems.push(`plural without "other" in ${lang}: ${k}`);
  }
}

/** What must match between the languages: everything but the words. */
const blockShape = (b: LegalBlock): string => {
  if ("ul" in b) return `ul:${b.ul.length}`;
  if ("table" in b) return `table:${b.table.rows.map((r) => r.length).join(",")}/${b.table.head.length}`;
  if ("note" in b) return `note:${b.tone}`;
  return Object.keys(b)[0]!;
};
const links = (t: LegalText) => JSON.stringify(t).match(/\]\([^)]+\)/g)?.length ?? 0;
for (const doc of LEGAL_DOCS) {
  const { he: h, en: e } = LEGAL_TEXTS[doc];
  const shape = (t: LegalText) => [`short ${t.short.map((s) => s.icon).join()}`, ...t.sections.map((s) => `${s.id} ${s.icon} ${s.blocks.map(blockShape).join(" ")}`)];
  const [a, b] = [shape(h), shape(e)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) problems.push(`legal ${doc}: he "${a[i]}" but en "${b[i]}"`);
  if (links(h) !== links(e)) problems.push(`legal ${doc}: ${links(h)} links in he, ${links(e)} in en`);
  for (const t of [h, e]) {
    if (new Set(t.sections.map((s) => s.id)).size !== t.sections.length) problems.push(`legal ${doc}: a section id is used twice`);
    for (const s of t.sections) for (const x of s.blocks) if ("table" in x && x.table.rows.some((r) => r.length !== x.table.head.length)) problems.push(`legal ${doc}: uneven table in ${s.id}`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`i18n ok: ${he.size} keys in he and en`);
