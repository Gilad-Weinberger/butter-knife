/**
 * CheeseFork calendar link, the pure part (unit-tested).
 *
 * CheeseFork writes a signed-in student's schedule to https://files.cheesefork.cf/{user}/{semester}.ics,
 * a fixed address, but only when they open its "Export" window. So cheesefork.content.ts opens
 * that window for them, in the tab Cheesefork++ asked for, and the link is read from it.
 */
import { FIXTURE_ORIGIN } from "./config";

export const CHEESEFORK_HOME = "https://cheesefork.cf/";
export const CHEESEFORK_FIXTURE_HOME = `${FIXTURE_ORIGIN}/cheesefork`;

/** The schedule page for one semester ("202601"). */
export function cheeseforkPage(semester: string, home = CHEESEFORK_HOME): string {
  return `${home}?semester=${semester}`;
}

/** CheeseFork's file name for a semester: 202601 → winter-2026-2027, 202602 → spring-2027, 202603 → summer-2027. */
export function cheeseforkFileName(semester: string): string | null {
  const m = /^(\d{4})0([1-3])$/.exec(semester);
  if (!m) return null;
  const year = Number(m[1]);
  if (m[2] === "1") return `winter-${year}-${year + 1}.ics`;
  return `${m[2] === "2" ? "spring" : "summer"}-${year + 1}.ics`;
}

const LINK_RE = /^https:\/\/files\.cheesefork\.cf\/[A-Za-z0-9_-]{1,128}\/([a-z0-9-]+\.ics)$/;
const FIXTURE_LINK_RE = /^http:\/\/localhost:4010\/cheesefork-files\/[A-Za-z0-9_-]{1,128}\/([a-z0-9-]+\.ics)$/;

/**
 * What the page's link is: the asked semester's calendar, another semester's (CheeseFork opens
 * its latest one when it doesn't have the asked one), or not a CheeseFork link at all.
 */
export function readCheeseforkLink(raw: unknown, semester: string, opts: { allowFixture: boolean }): { state: "link"; link: string } | { state: "other_semester" } | null {
  if (typeof raw !== "string" || raw.length > 500) return null;
  const file = (LINK_RE.exec(raw) ?? (opts.allowFixture ? FIXTURE_LINK_RE.exec(raw) : null))?.[1];
  if (!file) return null;
  return file === cheeseforkFileName(semester) ? { state: "link", link: raw } : { state: "other_semester" };
}

/** What cheesefork.content.ts reports to the worker. */
export type CheeseforkReport = { type: "cheesefork.found"; link: string } | { type: "cheesefork.none"; reason: "empty" | "failed" };
