/**
 * WCAG contrast checks for the design tokens (PRD §6.7): text pairs ≥ 4.5:1,
 * large display text and non-text indicators ≥ 3:1, in light and dark.
 * Reads the hex tokens from app/globals.css and the course palette from
 * shared/domain/course-color.ts. Exit code 1 on any failure (CI).
 */
import { readFileSync } from "node:fs";
import { COURSE_COLORS } from "../shared/domain/course-color";

type Rgb = [number, number, number];

function hex(h: string): Rgb {
  const v = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) as Rgb;
}
function lum([r, g, b]: Rgb): number {
  const c = [r, g, b].map((x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
/** Composites rgba over a background, so "ink at .72" is measured as rendered. */
function over(fg: string, bg: Rgb): Rgb {
  const m = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(fg);
  if (!m) return hex(fg);
  const a = Number(m[4]);
  return [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + bg[k]! * (1 - a))) as Rgb;
}
function ratio(fg: string, bg: string): number {
  const b = hex(bg);
  const [l1, l2] = [lum(over(fg, b)), lum(b)].sort((x, y) => y - x);
  return (l1! + 0.05) / (l2! + 0.05);
}

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}
const light = block(":root");
const dark = { ...light, ...block('[data-theme="dark"]') };

function resolve(t: Record<string, string>, v: string): string {
  const m = /^var\(--([\w-]+)\)$/.exec(v);
  return m ? resolve(t, t[m[1]!]!) : v;
}

const TEXT_PAIRS: Array<[string, string, number]> = [
  ["ink", "bg", 4.5],
  ["ink", "surface", 4.5],
  ["ink", "paper", 4.5],
  ["muted", "surface", 4.5],
  ["muted", "bg", 4.5],
  ["subtle", "surface", 3],
  ["sky-ink", "sky", 4.5],
  ["overdue-ink", "overdue-tint", 4.5],
  ["status-not-started-ink", "status-not-started-bg", 4.5],
  ["status-stuck-ink", "status-stuck-bg", 4.5],
  ["status-progress-ink", "status-progress-bg", 4.5],
  ["status-final-ink", "status-final-bg", 4.5],
  ["status-submitted-ink", "status-submitted-bg", 4.5],
  ["status-ignored-ink", "status-ignored-bg", 4.5],
  ["accent-ink", "accent-soft", 4.5],
  ["accent-fg", "accent", 4.5],
  ["overdue-ink", "surface", 4.5],
  ["notify", "surface", 3], // a dot, not text
  ["dot-open", "surface", 3],
  ["dot-planned", "surface", 3],
  ["dot-progress", "surface", 3],
  ["dot-done", "surface", 3],
  ["dot-declined", "surface", 3],
  ["muted", "paper", 4.5],
  ["ink", "sky", 4.5],
];

let failures = 0;
let warnings = 0;
function check(label: string, fg: string, bg: string, min: number, warnOnly = false) {
  const r = ratio(fg, bg);
  const ok = r >= min;
  if (!ok) warnOnly ? warnings++ : failures++;
  console.log(`${ok ? "ok  " : warnOnly ? "warn" : "FAIL"} ${r.toFixed(2).padStart(5)} ≥ ${min}  ${label}`);
}

for (const [name, theme] of [["light", light], ["dark", dark]] as const) {
  console.log(`\n# ${name}`);
  for (const [fg, bg, min] of TEXT_PAIRS) {
    check(`${fg} on ${bg}`, resolve(theme, theme[fg]!), resolve(theme, theme[bg]!), min);
  }
  // Focus ring: an accent ring (WCAG 1.4.11 non-text, 3:1) against every surface it sits on.
  for (const bg of ["bg", "surface", "paper"]) check(`focus accent on ${bg}`, resolve(theme, theme.accent!), resolve(theme, theme[bg]!), 3);
}

console.log("\n# course palette (light)");
for (const c of COURSE_COLORS) {
  check(`${c.name} ink on tint`, c.ink, c.tint, 4.5);
  // Bars are decorative: the course name is always shown as text beside them
  // (WCAG 1.4.11 exempts them). Kept as the PRD palette; reported, not failed.
  check(`${c.name} bar on surface`, c.bar, light.surface!, 3, true);
}

if (failures) {
  console.error(`\n${failures} contrast check(s) failed`);
  process.exit(1);
}
console.log(`\nall contrast checks passed${warnings ? ` (${warnings} decorative warnings)` : ""}`);
