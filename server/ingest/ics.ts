/**
 * A small, strict iCalendar (RFC 5545) reader: enough for Moodle and CheeseFork
 * exports. Pure (no I/O), so it is unit-tested against golden fixtures.
 *
 * - unfolds continuation lines (CRLF + space/tab)
 * - unescapes TEXT values (\n \, \; \\)
 * - DATE-TIME in UTC ("Z"), with TZID (any IANA zone), or floating
 *   (floating and unknown zones are read as Asia/Jerusalem)
 * - all-day DATE values
 * - RRULE / RDATE / EXDATE expansion inside a window
 */
import { TZDate } from "@date-fns/tz";
import { RRule } from "rrule";

export const DEFAULT_TZ = "Asia/Jerusalem";
const MAX_OCCURRENCES_PER_EVENT = 400;
const MAX_EVENTS = 5000;

export interface IcsProperty {
  name: string;
  params: Record<string, string>;
  value: string;
}

export interface IcsEvent {
  uid: string;
  summary: string;
  description: string | null;
  location: string | null;
  categories: string[];
  url: string | null;
  start: Date;
  end: Date;
  allDay: boolean;
  /** The original start for recurring instances; equals start otherwise. */
  recurrenceStart: Date;
  isRecurring: boolean;
  raw: Record<string, IcsProperty[]>;
}

export class IcsParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IcsParseError";
  }
}

export function looksLikeIcs(text: string): boolean {
  return /^﻿?\s*BEGIN:VCALENDAR/i.test(text);
}

export function looksLikeHtml(text: string): boolean {
  return /^﻿?\s*(<!doctype html|<html|<head|<body)/i.test(text) || /<form[^>]+login/i.test(text.slice(0, 20_000));
}

/** RFC 5545 §3.1: a line starting with a space or tab continues the previous one. */
export function unfold(text: string): string[] {
  const lines = text.replace(/\r\n|\r/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length > 0) {
      out[out.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      out.push(line);
    }
  }
  return out;
}

export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

/** Splits `NAME;P1=V1;P2="V;2":value`, honoring quoted parameter values. */
export function parseLine(line: string): IcsProperty | null {
  let i = 0;
  let inQuotes = false;
  let colon = -1;
  for (; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ":" && !inQuotes) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts: string[] = [];
  let buf = "";
  inQuotes = false;
  for (const ch of head) {
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === ";" && !inQuotes) {
      parts.push(buf);
      buf = "";
    } else buf += ch;
  }
  parts.push(buf);
  const name = (parts.shift() ?? "").toUpperCase();
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const p of parts) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name, params, value };
}

function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Windows-style or vendor TZIDs ("Israel Standard Time", "/Asia/Jerusalem") fall back to Jerusalem. */
function resolveZone(tzid: string | undefined): string {
  if (!tzid) return DEFAULT_TZ;
  const cleaned = tzid.replace(/^\/+/, "").trim();
  if (isValidZone(cleaned)) return cleaned;
  if (/israel|jerusalem/i.test(cleaned)) return DEFAULT_TZ;
  return DEFAULT_TZ;
}

export interface IcsDate {
  date: Date;
  allDay: boolean;
}

export function parseIcsDate(prop: IcsProperty): IcsDate {
  const v = prop.value.trim();
  const isDate = prop.params.VALUE?.toUpperCase() === "DATE" || /^\d{8}$/.test(v);
  if (isDate) {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
    if (!m) throw new IcsParseError(`bad DATE ${v}`);
    const zone = resolveZone(prop.params.TZID);
    return { date: new Date(new TZDate(+m[1]!, +m[2]! - 1, +m[3]!, 0, 0, 0, zone).getTime()), allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!m) throw new IcsParseError(`bad DATE-TIME ${v}`);
  const [, y, mo, d, h, mi, s, z] = m;
  if (z) return { date: new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0))), allDay: false };
  const zone = resolveZone(prop.params.TZID);
  return { date: new Date(new TZDate(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0), zone).getTime()), allDay: false };
}

const DURATION_RE = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

export function parseDuration(value: string): number | null {
  const m = DURATION_RE.exec(value.trim());
  if (!m) return null;
  const [, sign, w, d, h, mi, s] = m;
  const ms = ((+(w ?? 0) * 7 + +(d ?? 0)) * 86_400 + +(h ?? 0) * 3600 + +(mi ?? 0) * 60 + +(s ?? 0)) * 1000;
  return sign === "-" ? -ms : ms;
}

interface RawEvent {
  props: Record<string, IcsProperty[]>;
}

/** Splits the calendar into VEVENT property maps (VALARM and other nested blocks are skipped). */
export function readEvents(text: string): RawEvent[] {
  if (!looksLikeIcs(text)) throw new IcsParseError("not an iCalendar file");
  const events: RawEvent[] = [];
  let current: RawEvent | null = null;
  let nested = 0;
  for (const line of unfold(text)) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === "BEGIN") {
      const what = prop.value.toUpperCase();
      if (what === "VEVENT" && !current) current = { props: {} };
      else if (current) nested++;
      continue;
    }
    if (prop.name === "END") {
      const what = prop.value.toUpperCase();
      if (current && nested > 0) nested--;
      else if (what === "VEVENT" && current) {
        events.push(current);
        current = null;
        if (events.length > MAX_EVENTS) throw new IcsParseError("too many events");
      }
      continue;
    }
    if (current && nested === 0) (current.props[prop.name] ??= []).push(prop);
  }
  return events;
}

function first(props: Record<string, IcsProperty[]>, name: string): IcsProperty | undefined {
  return props[name]?.[0];
}

function textOf(props: Record<string, IcsProperty[]>, name: string): string | null {
  const p = first(props, name);
  if (!p) return null;
  const v = unescapeText(p.value).trim();
  return v.length ? v : null;
}

export interface ExpandWindow {
  from: Date;
  to: Date;
}

/**
 * Parses every VEVENT. Recurring events are expanded inside `window` (events
 * without RRULE are returned as-is, wherever they fall).
 */
export function parseIcs(text: string, window?: ExpandWindow): IcsEvent[] {
  const out: IcsEvent[] = [];
  const overrides = new Map<string, Map<number, RawEvent>>();
  const raws = readEvents(text);

  // RECURRENCE-ID instances replace the matching generated occurrence.
  for (const r of raws) {
    const rid = first(r.props, "RECURRENCE-ID");
    const uid = textOf(r.props, "UID");
    if (rid && uid) {
      const at = parseIcsDate(rid).date.getTime();
      if (!overrides.has(uid)) overrides.set(uid, new Map());
      overrides.get(uid)!.set(at, r);
    }
  }

  for (const r of raws) {
    if (first(r.props, "RECURRENCE-ID")) continue;
    const status = textOf(r.props, "STATUS");
    if (status?.toUpperCase() === "CANCELLED") continue;
    const uid = textOf(r.props, "UID");
    const dtstart = first(r.props, "DTSTART");
    if (!uid || !dtstart) continue;
    const start = parseIcsDate(dtstart);
    const dtend = first(r.props, "DTEND");
    const durationProp = first(r.props, "DURATION");
    let durationMs: number;
    if (dtend) durationMs = Math.max(0, parseIcsDate(dtend).date.getTime() - start.date.getTime());
    else if (durationProp) durationMs = Math.max(0, parseDuration(durationProp.value) ?? 0);
    else durationMs = start.allDay ? 86_400_000 : 0;

    const base = {
      uid,
      summary: textOf(r.props, "SUMMARY") ?? "",
      description: textOf(r.props, "DESCRIPTION"),
      location: textOf(r.props, "LOCATION"),
      categories: (r.props.CATEGORIES ?? []).flatMap((p) =>
        p.value.split(/(?<!\\),/).map((c) => unescapeText(c).trim()).filter(Boolean),
      ),
      url: textOf(r.props, "URL"),
      allDay: start.allDay,
      raw: r.props,
    };

    const rrule = first(r.props, "RRULE");
    if (!rrule || !window) {
      out.push({ ...base, start: start.date, end: new Date(start.date.getTime() + durationMs), recurrenceStart: start.date, isRecurring: false });
      continue;
    }

    const exdates = new Set(
      (r.props.EXDATE ?? []).flatMap((p) =>
        p.value.split(",").map((v) => parseIcsDate({ ...p, value: v }).date.getTime()),
      ),
    );
    const rdates = (r.props.RDATE ?? []).flatMap((p) => p.value.split(",").map((v) => parseIcsDate({ ...p, value: v }).date));
    for (const at of expandRule(rrule.value, start.date, window, durationMs).concat(rdates)) {
      if (exdates.has(at.getTime())) continue;
      if (at.getTime() + durationMs < window.from.getTime() || at.getTime() > window.to.getTime()) continue;
      const override = overrides.get(uid)?.get(at.getTime());
      if (override) {
        const os = first(override.props, "DTSTART");
        const oe = first(override.props, "DTEND");
        if (textOf(override.props, "STATUS")?.toUpperCase() === "CANCELLED") continue;
        const s = os ? parseIcsDate(os).date : at;
        const e = oe ? parseIcsDate(oe).date : new Date(s.getTime() + durationMs);
        out.push({
          ...base,
          summary: textOf(override.props, "SUMMARY") ?? base.summary,
          location: textOf(override.props, "LOCATION") ?? base.location,
          start: s,
          end: e,
          recurrenceStart: at,
          isRecurring: true,
        });
        continue;
      }
      out.push({ ...base, start: at, end: new Date(at.getTime() + durationMs), recurrenceStart: at, isRecurring: true });
    }
  }
  return out;
}

/**
 * Expands an RRULE in Jerusalem wall-clock time so weekly lessons keep their
 * local hour across the DST changes. rrule.js works on "floating" UTC dates,
 * so we convert the start to a fake-UTC wall clock and back.
 */
function expandRule(rule: string, dtstart: Date, window: ExpandWindow, durationMs: number): Date[] {
  const wall = (d: Date) => {
    const z = new TZDate(d.getTime(), DEFAULT_TZ);
    return new Date(Date.UTC(z.getFullYear(), z.getMonth(), z.getDate(), z.getHours(), z.getMinutes(), z.getSeconds()));
  };
  const unwall = (d: Date) =>
    new Date(new TZDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), DEFAULT_TZ).getTime());

  let options;
  try {
    options = RRule.parseString(rule);
  } catch {
    throw new IcsParseError("bad RRULE");
  }
  if (options.until) options.until = wall(options.until);
  const r = new RRule({ ...options, dtstart: wall(dtstart) });
  const from = wall(new Date(window.from.getTime() - durationMs));
  const to = wall(window.to);
  const dates: Date[] = [];
  r.between(from, to, true, (d) => {
    dates.push(unwall(d));
    return dates.length < MAX_OCCURRENCES_PER_EVENT;
  });
  return dates;
}
