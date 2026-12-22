/**
 * A Notion-style icon for every assignment and task: an emoji picked "at random", but
 * deterministically from the item id, so it is the same on every device and reload and
 * needs no database column. Most picks lean toward the course's field (by faculty code,
 * the first two digits of the course number); the rest come from a general pool.
 *
 * WHAT NEVER GOES INTO A POOL (enforced by DENY and tests/unit/item-icon.test.ts):
 * - Status or deadline lookalikes: check marks, crosses, warning signs, clocks, calendars,
 *   bells, sirens, colored circles and flags. Status pills and due dates own those meanings.
 * - The source glyphs the PRD reserves (§6.9): mortarboard (Moodle), cheese (CheeseFork),
 *   terminal/keyboard (GR++), sigma (WebWork), pencil (Gradescope), calendar (Google), and their lookalikes at
 *   16px (⛰️ looks like a cheese wedge in Segoe UI Emoji).
 * - Anything negative or alarming: skulls, crying or angry faces, broken hearts, fire,
 *   bombs. A homework card is not an emergency.
 * - People, faces, body parts that gesture, skin tones and gendered emoji. Their meaning
 *   varies, and some hand gestures are rude in Israel.
 * - Flags, religious, political or national symbols (including the watermelon and the
 *   rainbow, which read as political).
 * - Food or drink with religious or cultural weight, anything adult, drugs, weapons,
 *   money and gambling (dice, slot machines).
 * - ZWJ sequences, skin-tone modifiers and regional indicators: they split into several
 *   glyphs or show as boxes on some systems.
 */

/** Share of picks that come from the course's field pool (the rest: general pool). */
const FIELD_SHARE = 6; // out of 10

export const GENERAL_POOL = [
  "📚", "📝", "📒", "📓", "📘", "📗", "📙", "🗂️", "📎", "🧠", "🎯", "🚀", "🌟", "🍀", "🪴", "🎨",
  "🧭", "🔍", "💎", "🦉", "🐙", "🦊", "🐢", "🐝", "🌊", "🐧", "🌻", "🌵", "🧊", "🪁", "🎈",
] as const;

/** Pools by Technion faculty code (the first two digits of the 6-digit course number). */
export const FIELD_POOLS: Readonly<Record<string, readonly string[]>> = {
  "01": ["🏗️", "🌉", "🧱", "🏢"], // civil and environmental engineering
  "03": ["⚙️", "🔧", "🛠️", "🔩"], // mechanical engineering
  "04": ["🔌", "🔋", "📡", "🎛️"], // electrical and computer engineering
  "05": ["⚗️", "🛢️", "🏭", "🧪"], // chemical engineering
  "06": ["🧫", "🌾", "🍞", "🥕"], // biotechnology and food engineering
  "08": ["✈️", "🚀", "🛰️", "🛩️"], // aerospace engineering
  "09": ["📊", "📈", "🏭", "📦"], // industrial engineering and management, data science
  "10": ["📐", "📏", "🔢", "🧮", "♾️"], // mathematics
  "11": ["🔭", "🧲", "⚛️", "🪐", "💡"], // physics
  "12": ["🧪", "⚗️", "🧫"], // chemistry
  "13": ["🧬", "🌱", "🔬", "🦠"], // biology
  "20": ["🏛️", "✏️", "🏠", "📐"], // architecture and town planning
  "21": ["🍎", "📖", "✏️"], // education in science and technology
  "23": ["💻", "🧩", "🖥️", "🤖", "💾", "🕹️"], // computer science
  "27": ["🫀", "🩺", "🧠", "🫁"], // medicine
  "31": ["🔩", "🧱", "🪨", "💎"], // materials science
  "32": ["📖", "🎭", "🖋️", "📜"], // humanities and arts
  "33": ["🫀", "🔬", "🦾", "🧬"], // biomedical engineering
  "39": ["⚽", "🏀", "🎾", "🏐", "🏓"], // sport
};

/** Emoji that must never be picked (see the header). Tests check every pool against it. */
export const DENY: ReadonlySet<string> = new Set([
  // status and deadline lookalikes
  "✅", "☑️", "✔️", "❌", "❎", "⚠️", "❗", "❓", "🚫", "⛔", "⏰", "⏱️", "⌛", "⏳", "📅", "📆", "🗓️",
  "🔔", "🚨", "🔴", "🟢", "🟡", "🏁", "🚩",
  // reserved source glyphs, and lookalikes: ⛰️ renders as a yellow wedge on Windows (reads as cheese)
  "🎓", "🧀", "⌨️", "Σ", "✎", "⛰️", "🏔️",
  // negative or alarming
  "💀", "☠️", "😭", "😡", "💔", "🤮", "🪦", "🔥", "💣", "🧨",
  // hand gestures
  "🖕", "👌", "👎", "👍", "✌️",
  // religious, national, political
  "✡️", "✝️", "☪️", "🕎", "🇮🇱", "🍉", "🌈",
  // culturally loaded food and drink, adult, drugs
  "🥓", "🐖", "🍷", "🍺", "🍑", "🍆", "💊", "💉", "🚬",
  // weapons
  "🔫", "🗡️", "⚔️", "🪓",
  // money and gambling
  "💰", "💸", "🎰", "🎲",
]);

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The pool for a course number, or null when its faculty has none (or there is no course). */
export function fieldPool(courseNumber: string | null | undefined): readonly string[] | null {
  if (!courseNumber || !/^\d{6}$/.test(courseNumber)) return null;
  return FIELD_POOLS[courseNumber.slice(0, 2)] ?? null;
}

/** The item's icon: stable for a given id, leaning toward its course's field. */
export function itemIcon(id: string, courseNumber?: string | null): string {
  const h = fnv1a(id);
  const field = fieldPool(courseNumber);
  const pool = field && h % 10 < FIELD_SHARE ? field : GENERAL_POOL;
  return pool[Math.floor(h / 10) % pool.length]!;
}

/** The glyph the PRD reserves for each source (§6.9), or null for manual items and tasks. */
export const SOURCE_ICONS = { moodle: "🎓", grpp: "⌨️", webwork: "Σ", gradescope: "✎" } as const;

export function sourceIcon(source: string): string | null {
  return (SOURCE_ICONS as Record<string, string>)[source] ?? null;
}
