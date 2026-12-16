/**
 * Fails CI when he.json and en.json don't have the same keys, or a value is empty.
 * Also checks that every ICU plural has an "other" branch.
 */
import { readFileSync } from "node:fs";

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
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`i18n ok: ${he.size} keys in he and en`);
