/**
 * Only allow-listed NEXT_PUBLIC_* variables may exist: anything NEXT_PUBLIC_ is
 * inlined into the browser bundle. Checks .env.example and all source files.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// VAPID public key is public by design (Web Push, M3). The extension IDs and store link are public by design.
const ALLOWED = new Set(["NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_ID", "NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_STORE_URL"]);
const SKIP = new Set(["node_modules", ".next", ".git", "test-results", "playwright-report", "supabase", ".output", ".wxt"]);
const found = new Map<string, string>();

function scan(path: string) {
  for (const m of readFileSync(path, "utf8").matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) {
    if (!ALLOWED.has(m[0])) found.set(m[0], path);
  }
}
function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|mts|mjs|js)$/.test(name) && !p.endsWith("check-env.ts")) scan(p);
  }
}
scan(".env.example");
walk(".");
if (found.size) {
  for (const [k, f] of found) console.error(`${k} is not allow-listed (${f})`);
  process.exit(1);
}
console.log(`env ok: only ${[...ALLOWED].join(", ")} is public`);
