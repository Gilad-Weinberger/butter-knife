/**
 * Moodle token capture, the pure part (unit-tested).
 *
 * Cheesefork++ asks the server for a one-time Moodle mobile sign-in link (launch.php with a
 * passport) and hands it to the extension. The extension opens it; once the student is signed
 * in, Moodle answers launch.php with `Location: moodlemobile://token=…`. The extension reads
 * that header and gives the link back to the page, which sends it to the server exactly like
 * a pasted link. The server checks the signature against the passport, so a link from any
 * other sign-in is refused there.
 */
import { FIXTURE_ORIGIN } from "./config";
import { parseCourseIds } from "./gradescope";

/** Below the server's 10-minute attempt lifetime, so a captured link is always still usable. */
export const ATTEMPT_TTL_MS = 9 * 60 * 1000;
/** Moodle may land on its home page after the Technion sign-in instead of finishing launch.php. */
export const MAX_RELAUNCHES = 2;

const MOODLE_HOST_RE = /^moodle\d{2}\.technion\.ac\.il$/i;
const LAUNCH_PATH = "/admin/tool/mobile/launch.php";
const TOKEN_LINK_RE = /^moodlemobile:\/\/token=[A-Za-z0-9+/=_-]+$/;

/** The launch URL, if it is a real Moodle mobile sign-in link (or the dev fixture's). */
export function parseLaunchUrl(raw: unknown, opts: { allowFixture: boolean }): URL | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const real = u.protocol === "https:" && !u.port && MOODLE_HOST_RE.test(u.hostname);
  const fixture = opts.allowFixture && u.origin === FIXTURE_ORIGIN;
  if (!real && !fixture) return null;
  if (u.pathname !== LAUNCH_PATH || u.username || u.password) return null;
  if (!/^[0-9a-f]{16,64}$/i.test(u.searchParams.get("passport") ?? "")) return null;
  if (u.searchParams.get("urlscheme") !== "moodlemobile") return null;
  return u;
}

export function isLaunchRequest(url: string): boolean {
  try {
    return new URL(url).pathname === LAUNCH_PATH;
  } catch {
    return false;
  }
}

/** The moodlemobile:// link in a response's Location header, if there is one. */
export function tokenLinkFromHeaders(headers: ReadonlyArray<{ name: string; value?: string }> | undefined): string | null {
  for (const h of headers ?? []) {
    if (h.name.toLowerCase() !== "location") continue;
    const v = (h.value ?? "").trim();
    if (TOKEN_LINK_RE.test(v)) return v;
  }
  return null;
}

/**
 * After a page in the sign-in tab finishes loading: should the extension open the launch link
 * again? Yes when the tab is on a signed-in page of the same Moodle (not launch.php, not a
 * login page), because the sign-in went to the home page instead of back to launch.php.
 */
export function shouldRelaunch(tabUrl: string | undefined, launchUrl: string, relaunches: number): boolean {
  if (!tabUrl || relaunches >= MAX_RELAUNCHES) return false;
  let tab: URL;
  try {
    tab = new URL(tabUrl);
  } catch {
    return false;
  }
  const launch = new URL(launchUrl);
  if (tab.origin !== launch.origin) return false;
  if (tab.pathname === LAUNCH_PATH) return false;
  return !/^\/(login|auth)\//.test(tab.pathname);
}

// ---- GR++ (grades.cs) calendar link ----

/** Where the GR++ capture starts: the student signs in, then Settings → Auto-update. */
export const GRPP_HOME = "https://grades.cs.technion.ac.il/";
const GRPP_LINK_RE = /^https:\/\/grades\.cs\.technion\.ac\.il\/cal\/[^/\s"'<>]+\/[^/\s"'<>]+\/?$/;
const GRPP_LINK_IN_TEXT_RE = /https:\/\/grades\.cs\.technion\.ac\.il\/cal\/[^/\s"'<>]+\/[^/\s"'<>]+/;
const FIXTURE_GRPP_LINK_RE = /^http:\/\/localhost:4010\/cal\/[^/\s"'<>]+\/[^/\s"'<>]+\/?$/;
const FIXTURE_GRPP_LINK_IN_TEXT_RE = /http:\/\/localhost:4010\/cal\/[^/\s"'<>]+\/[^/\s"'<>]+/;

/** The GR++ calendar link, if `raw` is exactly one (or, when allowed, the fixture's). */
export function parseGrppLink(raw: unknown, opts: { allowFixture: boolean }): string | null {
  if (typeof raw !== "string" || raw.length > 1000) return null;
  const v = raw.trim();
  if (GRPP_LINK_RE.test(v)) return v;
  if (opts.allowFixture && FIXTURE_GRPP_LINK_RE.test(v)) return v;
  return null;
}

/** The first GR++ calendar link in a page's text, link targets or field values. */
export function findGrppLink(texts: readonly string[], opts: { allowFixture: boolean }): string | null {
  for (const t of texts) {
    const m = GRPP_LINK_IN_TEXT_RE.exec(t) ?? (opts.allowFixture ? FIXTURE_GRPP_LINK_IN_TEXT_RE.exec(t) : null);
    if (m) return parseGrppLink(m[0], opts);
  }
  return null;
}

/** A course on grades.cs, as the app links it: /{8-digit course}/{semester}/. */
const GRPP_COURSE_RE = /^https:\/\/grades\.cs\.technion\.ac\.il\/\d{8}\/\d{4}0[1-3]\/$/;

/**
 * The student's grades.cs session in a page address (`?COOKIE=…`), exactly as written there.
 * It is only ever used to open another grades.cs page in this browser: never stored or sent.
 */
export function grppSession(raw: string | undefined): string | null {
  if (!raw?.startsWith(GRPP_HOME)) return null;
  return /[?&]COOKIE=([^&#\s"'<>]{1,500})/.exec(raw)?.[1] ?? null;
}

/** The course's homework page, signed in. Without a session it is a 404, so open the course link then. */
export function grppHomeworkUrl(courseUrl: string, session: string): string {
  return `${courseUrl}hw.html?COOKIE=${session}`;
}

export function isExpired(startedAt: number, now = Date.now()): boolean {
  return now - startedAt > ATTEMPT_TTL_MS;
}

// ---- Messages from the Cheesefork++ page (chrome.runtime.sendMessage(EXTENSION_ID, …)) ----

export type Request =
  | { type: "ping" }
  | { type: "capture.start"; launchUrl: string }
  | { type: "grpp.start" }
  | { type: "cheesefork.start"; semester: string }
  | { type: "grpp.open"; url: string }
  | { type: "webwork.open"; launchUrl: string; setName: string }
  | { type: "webwork.start"; tools: unknown }
  | { type: "gradescope.list"; signIn: boolean }
  | { type: "gradescope.read"; courses: string[] }
  | { type: "config.set"; semester: string; gradescope: boolean }
  | { type: "capture.poll"; attemptId: string }
  | { type: "capture.cancel"; attemptId: string };

export type PollResult = { state: "pending" } | { state: "link"; link: string } | { state: "data"; data: unknown } | { state: "timeout" } | { state: "closed" } | { state: "unknown" };

export type Response =
  | { ok: true; version: string }
  | { ok: true; attemptId: string }
  | { ok: true }
  | ({ ok: true } & PollResult)
  | { ok: false; error: "bad_request" | "bad_launch_url" | "forbidden" | "internal" };

/** The app's SEMESTER_CODE_RE (shared/domain/semester.ts), e.g. "202601". */
const SEMESTER_RE = /^\d{4}0[1-3]$/;

export function parseRequest(msg: unknown): Request | null {
  if (!msg || typeof msg !== "object") return null;
  const m = msg as Record<string, unknown>;
  switch (m.type) {
    case "ping":
      return { type: "ping" };
    case "capture.start":
      return typeof m.launchUrl === "string" ? { type: "capture.start", launchUrl: m.launchUrl } : null;
    case "grpp.start":
      return { type: "grpp.start" };
    case "cheesefork.start":
      return typeof m.semester === "string" && SEMESTER_RE.test(m.semester) ? { type: "cheesefork.start", semester: m.semester } : null;
    case "grpp.open":
      return typeof m.url === "string" && GRPP_COURSE_RE.test(m.url) ? { type: "grpp.open", url: m.url } : null;
    case "webwork.open":
      return typeof m.launchUrl === "string" && typeof m.setName === "string" && m.setName.length <= 300 ? { type: "webwork.open", launchUrl: m.launchUrl, setName: m.setName } : null;
    case "webwork.start":
      return Array.isArray(m.tools) ? { type: "webwork.start", tools: m.tools } : null;
    case "gradescope.list":
      return { type: "gradescope.list", signIn: m.signIn === true };
    case "gradescope.read": {
      const courses = parseCourseIds(m.courses);
      return courses ? { type: "gradescope.read", courses } : null;
    }
    case "config.set":
      return typeof m.semester === "string" && SEMESTER_RE.test(m.semester) ? { type: "config.set", semester: m.semester, gradescope: m.gradescope === true } : null;
    case "capture.poll":
    case "capture.cancel":
      return typeof m.attemptId === "string" && /^[0-9a-f-]{36}$/.test(m.attemptId) ? { type: m.type, attemptId: m.attemptId } : null;
    default:
      return null;
  }
}
