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

export function isExpired(startedAt: number, now = Date.now()): boolean {
  return now - startedAt > ATTEMPT_TTL_MS;
}

// ---- Messages from the Cheesefork++ page (chrome.runtime.sendMessage(EXTENSION_ID, …)) ----

export type Request =
  | { type: "ping" }
  | { type: "capture.start"; launchUrl: string }
  | { type: "capture.poll"; attemptId: string }
  | { type: "capture.cancel"; attemptId: string };

export type PollResult = { state: "pending" } | { state: "link"; link: string } | { state: "timeout" } | { state: "closed" } | { state: "unknown" };

export type Response =
  | { ok: true; version: string }
  | { ok: true; attemptId: string }
  | ({ ok: true } & PollResult)
  | { ok: false; error: "bad_request" | "bad_launch_url" | "forbidden" | "internal" };

export function parseRequest(msg: unknown): Request | null {
  if (!msg || typeof msg !== "object") return null;
  const m = msg as Record<string, unknown>;
  switch (m.type) {
    case "ping":
      return { type: "ping" };
    case "capture.start":
      return typeof m.launchUrl === "string" ? { type: "capture.start", launchUrl: m.launchUrl } : null;
    case "capture.poll":
    case "capture.cancel":
      return typeof m.attemptId === "string" && /^[0-9a-f-]{36}$/.test(m.attemptId) ? { type: m.type, attemptId: m.attemptId } : null;
    default:
      return null;
  }
}
