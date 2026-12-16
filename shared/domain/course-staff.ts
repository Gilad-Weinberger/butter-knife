/**
 * Course staff per lesson. The SAP catalog lists each lesson as a schedule row
 * with "סוג" (הרצאה, תרגול, …), "מס." (the lesson number) and "מרצה/מתרגל".
 * CheeseFork titles a lesson "<סוג> <מס.> - <course>", so "<סוג> <מס.>" is the
 * key that joins a calendar block to the person who teaches it.
 */
export type StaffMap = Record<string, string>;

export interface SapScheduleRow {
  type: string;
  number: string | number;
  staff: string;
}

const MAX_NAME = 200;

export function staffKey(type: string, number: string | number): string {
  return `${type.trim().replace(/\s+/g, " ")} ${String(number).trim()}`;
}

/** Builds the label → names map. A lesson taught by several people lists them all, once each. */
export function buildStaffMap(rows: readonly SapScheduleRow[]): StaffMap {
  const names = new Map<string, string[]>();
  for (const r of rows) {
    const type = r.type.trim();
    const num = String(r.number).trim();
    if (!type || !/^\d+$/.test(num)) continue;
    const key = staffKey(type, num);
    const list = names.get(key) ?? [];
    for (const n of r.staff.split(/\r?\n/)) {
      const name = n.trim().replace(/\s+/g, " ");
      if (name && !list.includes(name)) list.push(name);
    }
    names.set(key, list);
  }
  const out: StaffMap = {};
  for (const [key, list] of names) if (list.length) out[key] = list.join(", ").slice(0, MAX_NAME);
  return out;
}

/** The staff for a lesson label such as "תרגול 12", or null. */
export function staffFor(map: unknown, label: string | null | undefined): string | null {
  if (!label || !map || typeof map !== "object") return null;
  const m = /^(.+?)\s+(\d+)$/.exec(label.trim());
  if (!m) return null;
  const v = (map as Record<string, unknown>)[staffKey(m[1] ?? "", m[2] ?? "")];
  return typeof v === "string" && v ? v : null;
}
