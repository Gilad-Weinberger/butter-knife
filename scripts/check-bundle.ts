/**
 * Scans the client bundle (.next/static) for anything that would let the browser
 * reach Supabase directly: the project URL, API keys or JWTs (ADR-0001).
 * Run after `next build`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = `${process.env.NEXT_DIST_DIR || ".next"}/static`;
const PATTERNS: Array<[string, RegExp]> = [
  ["Supabase URL", /[a-z0-9]{20}\.supabase\.co/],
  ["secret key", /sb_secret_[A-Za-z0-9_-]+/],
  ["publishable key", /sb_publishable_[A-Za-z0-9_-]+/],
  ["service_role", /service_role/],
  ["JWT", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/],
];

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(js|css|json|html|txt)$/.test(name)) yield p;
  }
}

let hits = 0;
let scanned = 0;
try {
  for (const f of files(ROOT)) {
    scanned++;
    const text = readFileSync(f, "utf8");
    for (const [label, re] of PATTERNS) {
      if (re.test(text)) {
        hits++;
        console.error(`${label} found in ${f}`);
      }
    }
  }
} catch {
  console.error(`${ROOT} not found: run \`next build\` first`);
  process.exit(1);
}
if (hits) process.exit(1);
console.log(`bundle ok: ${scanned} files scanned, no Supabase URL, keys or JWTs`);
