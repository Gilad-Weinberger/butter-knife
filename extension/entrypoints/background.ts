import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { autoForm, findSetUrl, hostAllowed, parseLtiLaunch, parseSetPage, parseSets, parseTools, setListFragment, type WebworkCourseOut, type WebworkSetOut, type WebworkToolIn } from "@/lib/webwork";
import {
  GRPP_HOME,
  grppHomeworkUrl,
  grppSession,
  isExpired,
  isLaunchRequest,
  parseGrppLink,
  parseLaunchUrl,
  parseRequest,
  shouldRelaunch,
  tokenLinkFromHeaders,
  type PollResult,
  type Request,
  type Response,
} from "@/lib/capture";
import { CHEESEFORK_FIXTURE_HOME, CHEESEFORK_HOME, cheeseforkPage, readCheeseforkLink, type CheeseforkReport } from "@/lib/cheesefork";
import {
  GRADESCOPE_ORIGIN,
  GS_ALARM,
  GS_ALARM_MIN,
  GS_EVERY_MS,
  PAUSE_MS,
  gradescopeImportBody,
  isAccountPage,
  parseAccount,
  parseCourse,
  readPlan,
  type GsAssignment,
  type GsCourse,
} from "@/lib/gradescope";
import { CSRF_HEADERS, SYNC_ALARM, SYNC_PERIOD_MIN, buildImportBody, parseConfig, readData, readTools, shouldRun } from "@/lib/sync";

declare const __CFPP_ORIGINS__: string[];
declare const __CFPP_ALLOW_FIXTURE__: boolean;
/** Development only: the fixture server instead of gradescope.com (WXT_GRADESCOPE_FIXTURE=1). */
declare const __CFPP_GRADESCOPE_FIXTURE__: string;
/** Development only: the fixture's CheeseFork page instead of cheesefork.cf (WXT_CHEESEFORK_FIXTURE=1). */
declare const __CFPP_CHEESEFORK_FIXTURE__: boolean;

/**
 * The service worker. It only talks to the Cheesefork++ page (externally_connectable) and only
 * watches the one sign-in tab it opened. State lives in storage.session (memory only, cleared
 * when the browser closes) because MV3 stops the worker whenever it is idle.
 */

interface Attempt {
  /**
   * moodle: read the token link from launch.php. grpp: the GR++ page script finds the calendar
   * link. webwork: a background walk through the LTI launches, no tab (tabId -1). gradescope: the
   * student's own pages, read in the background; a tab only when they have to sign in. cheesefork:
   * the CheeseFork page script opens the Export window and finds the calendar link.
   */
  kind: "moodle" | "grpp" | "webwork" | "gradescope" | "cheesefork";
  /** cheesefork: the semester whose schedule was asked for. */
  semester?: string;
  tabId: number;
  launchUrl: string;
  startedAt: number;
  relaunches: number;
  /** The Cheesefork++ tab that asked: it comes back to the front when the sign-in tab closes. */
  returnTo?: { tabId: number; windowId: number };
  result: { state: "link"; link: string } | { state: "data"; data: unknown } | { state: "closed" } | null;
}

const attemptKey = (id: string) => `attempt:${id}`;
const tabKey = (tabId: number) => `tab:${tabId}`;

async function getAttempt(id: string): Promise<Attempt | null> {
  const got = await browser.storage.session.get(attemptKey(id));
  return (got[attemptKey(id)] as Attempt | undefined) ?? null;
}

async function attemptForTab(tabId: number): Promise<{ id: string; attempt: Attempt } | null> {
  const got = await browser.storage.session.get(tabKey(tabId));
  const id = got[tabKey(tabId)] as string | undefined;
  if (!id) return null;
  const attempt = await getAttempt(id);
  return attempt ? { id, attempt } : null;
}

async function saveAttempt(id: string, attempt: Attempt): Promise<void> {
  await browser.storage.session.set({ [attemptKey(id)]: attempt, ...(attempt.tabId >= 0 ? { [tabKey(attempt.tabId)]: id } : {}) });
}

async function dropAttempt(id: string, attempt: Attempt): Promise<void> {
  await browser.storage.session.remove([attemptKey(id), tabKey(attempt.tabId)]);
}

type Sender = Parameters<Parameters<typeof browser.runtime.onMessageExternal.addListener>[0]>[1];

function returnTarget(sender: Sender): Attempt["returnTo"] {
  const tab = sender.tab;
  return tab?.id !== undefined && tab.windowId !== undefined ? { tabId: tab.id, windowId: tab.windowId } : undefined;
}

/**
 * Closes the tab an attempt opened. The Cheesefork++ tab is brought to the front first, so
 * Chrome doesn't fall back to whichever tab sits next to the closed one.
 */
async function closeTab(tabId: number, returnTo?: Attempt["returnTo"]): Promise<void> {
  if (tabId < 0) return;
  if (returnTo) {
    try {
      await browser.tabs.update(returnTo.tabId, { active: true });
      await browser.windows.update(returnTo.windowId, { focused: true });
    } catch {
      // the Cheesefork++ tab is gone: let Chrome pick
    }
  }
  try {
    await browser.tabs.remove(tabId);
  } catch {
    // already closed
  }
}

const MAX_HOPS = 5;
const MAX_PAGE_CHARS = 3_000_000;

/**
 * Opens one Moodle LTI activity with the student's own session (cookies) and follows the
 * launch form to WebWork. Returns its sets with their page links, or null when the activity
 * isn't WebWork (no set list) or leaves Technion hosts. Nothing is stored.
 */
async function launchSets(launchUrl: string, signal?: AbortSignal): Promise<WebworkSetOut[] | null> {
  const opts = { allowFixture: __CFPP_ALLOW_FIXTURE__ };
  let url = new URL(launchUrl);
  let init: RequestInit = { credentials: "include", redirect: "follow", signal };
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (!hostAllowed(url, opts)) return null;
    const res = await fetch(url, init);
    const landed = new URL(res.url || url.toString());
    if (!hostAllowed(landed, opts) || !res.ok) return null;
    const html = (await res.text()).slice(0, MAX_PAGE_CHARS);
    const fragment = setListFragment(html);
    if (fragment) return parseSets(fragment, landed);
    const form = autoForm(html, landed);
    if (!form) return null;
    url = form.action;
    if (form.method === "GET") {
      for (const [k, v] of form.fields) url.searchParams.set(k, v);
      init = { credentials: "include", redirect: "follow", signal };
    } else {
      init = { credentials: "include", redirect: "follow", signal, method: "POST", body: new URLSearchParams(form.fields) };
    }
  }
  return null;
}

/** One activity's sets with the student's progress; the set page links are dropped (withProgress). */
async function walkTool(tool: WebworkToolIn): Promise<WebworkSetOut[] | null> {
  const sets = await launchSets(tool.launchUrl);
  return sets && withProgress(sets);
}

const OPEN_SET_TIMEOUT_MS = 6000;

/** Where "Open in WeBWorK" goes: the set's own page, or the Moodle launch when it can't be found. */
async function webworkSetPage(launchUrl: string, setName: string): Promise<string> {
  try {
    const url = findSetUrl((await launchSets(launchUrl, AbortSignal.timeout(OPEN_SET_TIMEOUT_MS))) ?? [], setName);
    return url && hostAllowed(new URL(url), { allowFixture: __CFPP_ALLOW_FIXTURE__ }) ? url : launchUrl;
  } catch {
    return launchUrl;
  }
}

/**
 * Where "Open in grades.cs" goes: the course's homework page with the session of a grades.cs tab
 * that is already signed in, or the course's login page. The session stays in this function.
 */
async function grppPage(courseUrl: string): Promise<string> {
  const tabs = await browser.tabs.query({ url: `${GRPP_HOME}*` });
  tabs.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  for (const tab of tabs) {
    let session = grppSession(tab.url);
    if (!session && tab.id !== undefined) {
      // Right after the login the address may have no session, but the page's links do (grpp.content.ts).
      const link: unknown = await browser.tabs.sendMessage(tab.id, { type: "grpp.link" }).catch(() => null);
      session = typeof link === "string" ? grppSession(link) : null;
    }
    if (session) return grppHomeworkUrl(courseUrl, session);
  }
  return courseUrl;
}

/** Opens a page for the student, next to the Cheesefork++ tab that asked. */
async function openFor(sender: Sender, page: Promise<string>, fallback: string): Promise<void> {
  const url = await page.catch(() => fallback);
  await browser.tabs.create({ url, active: true, openerTabId: sender.tab?.id, index: sender.tab ? sender.tab.index + 1 : undefined });
}

/** At most this many set pages per course in one walk. */
const MAX_SET_PAGES = 30;

/**
 * Each set's progress and success rate from its own page, fetched one at a time with the same
 * session. Any failure leaves both null for that set: its dates still go through. The set page
 * links are dropped before the sets leave the worker.
 */
async function withProgress(sets: WebworkSetOut[]): Promise<WebworkSetOut[]> {
  const opts = { allowFixture: __CFPP_ALLOW_FIXTURE__ };
  const out: WebworkSetOut[] = [];
  let fetched = 0;
  for (const { url, ...set } of sets) {
    if (!url || fetched >= MAX_SET_PAGES) {
      out.push(set);
      continue;
    }
    fetched++;
    try {
      const u = new URL(url);
      if (!hostAllowed(u, opts)) throw new Error("host");
      const res = await fetch(u, { credentials: "include", redirect: "follow" });
      if (!res.ok || !hostAllowed(new URL(res.url || u.toString()), opts)) throw new Error("status");
      const read = parseSetPage((await res.text()).slice(0, MAX_PAGE_CHARS));
      out.push(read ? { ...set, ...read } : set);
    } catch {
      out.push(set);
    }
  }
  return out;
}

/** All tools, one at a time (gentle on Moodle and WebWork); sets merged per course. */
async function walkWebwork(tools: WebworkToolIn[]): Promise<{ courses: WebworkCourseOut[]; opened: number; withSets: number }> {
  const byCourse = new Map<string, WebworkCourseOut>();
  let withSets = 0;
  for (const tool of tools) {
    let sets: WebworkSetOut[] | null = null;
    try {
      sets = await walkTool(tool);
    } catch {
      sets = null;
    }
    if (!sets) continue;
    withSets++;
    const course = byCourse.get(tool.courseNumber) ?? { courseNumber: tool.courseNumber, courseName: tool.courseName, launchUrl: tool.launchUrl, sets: [] };
    for (const s of sets) if (!course.sets.some((x) => x.name === s.name)) course.sets.push(s);
    byCourse.set(tool.courseNumber, course);
  }
  return { courses: [...byCourse.values()], opened: tools.length, withSets };
}

const CONFIG_KEY = "cfpp:sync";
const LAST_WALK_KEY = "ww:lastWalkAt";
const RUNNING_KEY = "ww:running";

const GS_ORIGIN = __CFPP_GRADESCOPE_FIXTURE__ || GRADESCOPE_ORIGIN;
const GS_LAST_KEY = "gs:lastSyncAt";
const GS_RUNNING_KEY = "gs:running";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type AccountRead = { state: "signed_out" } | { state: "ok"; courses: GsCourse[] } | { state: "unreadable" };

/** The student's course list, with their own Gradescope session. */
async function readAccount(): Promise<AccountRead> {
  const res = await fetch(`${GS_ORIGIN}/account`, { credentials: "include", redirect: "follow" });
  if (res.status >= 500 || res.status === 429) return { state: "unreadable" };
  if (!isAccountPage(res.status, res.url, GS_ORIGIN)) return { state: "signed_out" };
  const courses = parseAccount((await res.text()).slice(0, MAX_PAGE_CHARS));
  return courses ? { state: "ok", courses } : { state: "unreadable" };
}

/** Course pages one at a time, with a pause between them. A page that can't be read stays null. */
async function readCourses(ids: readonly string[]): Promise<Array<{ id: string; assignments: GsAssignment[] | null }>> {
  const out: Array<{ id: string; assignments: GsAssignment[] | null }> = [];
  for (const id of ids) {
    if (out.length) await pause(PAUSE_MS);
    let assignments: GsAssignment[] | null = null;
    try {
      const res = await fetch(`${GS_ORIGIN}/courses/${id}`, { credentials: "include", redirect: "follow" });
      const landed = new URL(res.url);
      if (res.status === 429) {
        out.push({ id, assignments });
        break; // asked to slow down: leave the rest for the next sync
      }
      if (res.ok && landed.origin === GS_ORIGIN && landed.pathname.replace(/\/$/, "") === `/courses/${id}`) assignments = parseCourse((await res.text()).slice(0, MAX_PAGE_CHARS));
    } catch {
      assignments = null;
    }
    out.push({ id, assignments });
  }
  await browser.storage.local.set({ [GS_LAST_KEY]: Date.now() });
  return out;
}

/** Every 6 hours, only while Gradescope is connected in the app: list → which to read → read → import. */
async function backgroundGradescope(): Promise<void> {
  const got = await browser.storage.local.get([CONFIG_KEY, GS_LAST_KEY]);
  const config = parseConfig(got[CONFIG_KEY], new Set(__CFPP_ORIGINS__));
  if (!config?.gradescope) return;
  const running = (await browser.storage.session.get(GS_RUNNING_KEY))[GS_RUNNING_KEY];
  const now = Date.now();
  if (!shouldRun(now, typeof got[GS_LAST_KEY] === "number" ? got[GS_LAST_KEY] : null, typeof running === "number" ? running : null, GS_EVERY_MS)) return;
  await browser.storage.session.set({ [GS_RUNNING_KEY]: now });
  const post = (path: string, body: unknown) =>
    fetch(`${config.origin}/api/v1/gradescope/${path}`, { method: "POST", credentials: "include", headers: { ...CSRF_HEADERS, "content-type": "application/json" }, body: JSON.stringify(body) });
  try {
    const account = await readAccount();
    // Signed out or unreadable: wait for the next turn instead of asking every hour.
    await browser.storage.local.set({ [GS_LAST_KEY]: now });
    if (account.state !== "ok") return;
    const res = await post("courses", { semester: config.semester, courses: account.courses.slice(0, 200) });
    if (!res.ok) return;
    const ids = readPlan(readData(await res.json()));
    if (!ids?.length) return;
    const body = gradescopeImportBody(config.semester, account.courses, await readCourses(ids));
    if (body) await post("import", body);
  } catch {
    // offline or signed out: a later alarm tries again
  } finally {
    await browser.storage.session.remove(GS_RUNNING_KEY);
  }
}

const senderOrigin = (sender: Sender) => sender.origin ?? (sender.url ? new URL(sender.url).origin : "");

async function markWalked(): Promise<void> {
  await browser.storage.local.set({ [LAST_WALK_KEY]: Date.now() });
}

/**
 * The 30-minute background sync: the same steps as the page's (tools → walk → import), with
 * the student's app session. Quietly does nothing when the app never sent its config, the
 * student is signed out, Moodle isn't connected, or a walk ran in the last 10 minutes.
 */
async function backgroundSync(): Promise<void> {
  const allowed = new Set(__CFPP_ORIGINS__);
  const got = await browser.storage.local.get([CONFIG_KEY, LAST_WALK_KEY]);
  const config = parseConfig(got[CONFIG_KEY], allowed);
  if (!config) return;
  const running = (await browser.storage.session.get(RUNNING_KEY))[RUNNING_KEY];
  const now = Date.now();
  if (!shouldRun(now, typeof got[LAST_WALK_KEY] === "number" ? got[LAST_WALK_KEY] : null, typeof running === "number" ? running : null)) return;
  await browser.storage.session.set({ [RUNNING_KEY]: now });
  try {
    const qs = new URLSearchParams({ semester: config.semester });
    const toolsRes = await fetch(`${config.origin}/api/v1/webwork/tools?${qs}`, { credentials: "include", headers: CSRF_HEADERS });
    if (!toolsRes.ok) return;
    const raw = readTools(readData(await toolsRes.json()));
    const tools = raw ? parseTools(raw, { allowFixture: __CFPP_ALLOW_FIXTURE__ }) : null;
    if (!tools || tools.length === 0) return;
    const walked = await walkWebwork(tools);
    await markWalked();
    const body = buildImportBody(config.semester, walked.courses);
    if (!body) return;
    await fetch(`${config.origin}/api/v1/webwork/import`, {
      method: "POST",
      credentials: "include",
      headers: { ...CSRF_HEADERS, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // offline, signed out or WebWork down: the next alarm tries again
  } finally {
    await browser.storage.session.remove(RUNNING_KEY);
  }
}

async function handle(req: Request, sender: Sender): Promise<Response> {
  switch (req.type) {
    case "ping":
      return { ok: true, version: browser.runtime.getManifest().version };

    case "capture.start": {
      const launch = parseLaunchUrl(req.launchUrl, { allowFixture: __CFPP_ALLOW_FIXTURE__ });
      if (!launch) return { ok: false, error: "bad_launch_url" };
      const returnTo = returnTarget(sender);
      const tab = await browser.tabs.create({ url: launch.toString(), active: true, openerTabId: returnTo?.tabId });
      if (tab.id === undefined) return { ok: false, error: "internal" };
      const id = crypto.randomUUID();
      await saveAttempt(id, { kind: "moodle", tabId: tab.id, launchUrl: launch.toString(), startedAt: Date.now(), relaunches: 0, returnTo, result: null });
      return { ok: true, attemptId: id };
    }

    case "grpp.start": {
      // The student signs in to GR++ and opens Settings → Auto-update; grpp.content.ts reports the link.
      const returnTo = returnTarget(sender);
      const tab = await browser.tabs.create({ url: GRPP_HOME, active: true, openerTabId: returnTo?.tabId });
      if (tab.id === undefined) return { ok: false, error: "internal" };
      const id = crypto.randomUUID();
      await saveAttempt(id, { kind: "grpp", tabId: tab.id, launchUrl: GRPP_HOME, startedAt: Date.now(), relaunches: 0, returnTo, result: null });
      return { ok: true, attemptId: id };
    }

    case "cheesefork.start": {
      // Signed out, the student signs in there; cheesefork.content.ts does the rest.
      const returnTo = returnTarget(sender);
      const url = cheeseforkPage(req.semester, __CFPP_CHEESEFORK_FIXTURE__ ? CHEESEFORK_FIXTURE_HOME : CHEESEFORK_HOME);
      const id = crypto.randomUUID();
      // The attempt is saved before the page loads: its script asks about it right away.
      const tab = await browser.tabs.create({ url: "about:blank", active: true, openerTabId: returnTo?.tabId });
      if (tab.id === undefined) return { ok: false, error: "internal" };
      await saveAttempt(id, { kind: "cheesefork", semester: req.semester, tabId: tab.id, launchUrl: url, startedAt: Date.now(), relaunches: 0, returnTo, result: null });
      await browser.tabs.update(tab.id, { url });
      return { ok: true, attemptId: id };
    }

    case "grpp.open": {
      await openFor(sender, grppPage(req.url), req.url);
      return { ok: true };
    }

    case "webwork.open": {
      const launch = parseLtiLaunch(req.launchUrl, { allowFixture: __CFPP_ALLOW_FIXTURE__ })?.toString();
      if (!launch) return { ok: false, error: "bad_launch_url" };
      // Answer at once: finding the set takes a few page loads, and the page must not open its own link meanwhile.
      void openFor(sender, webworkSetPage(launch, req.setName), launch).catch(() => undefined);
      return { ok: true };
    }

    case "config.set": {
      // The origin was checked against the allowed app origins before handle() runs.
      await browser.storage.local.set({ [CONFIG_KEY]: { semester: req.semester, origin: senderOrigin(sender), gradescope: req.gradescope } });
      return { ok: true };
    }

    case "webwork.start": {
      const tools = parseTools(req.tools, { allowFixture: __CFPP_ALLOW_FIXTURE__ });
      if (!tools) return { ok: false, error: "bad_request" };
      const id = crypto.randomUUID();
      await saveAttempt(id, { kind: "webwork", tabId: -1, launchUrl: "", startedAt: Date.now(), relaunches: 0, result: null });
      void walkWebwork(tools).then(async (data) => {
        await markWalked();
        const attempt = await getAttempt(id);
        if (attempt && !attempt.result) await saveAttempt(id, { ...attempt, result: { state: "data", data } });
      });
      return { ok: true, attemptId: id };
    }

    case "gradescope.list": {
      const id = crypto.randomUUID();
      const attempt: Attempt = { kind: "gradescope", tabId: -1, launchUrl: "", startedAt: Date.now(), relaunches: 0, returnTo: returnTarget(sender), result: null };
      let account: AccountRead;
      try {
        account = await readAccount();
      } catch {
        account = { state: "unreadable" };
      }
      if (account.state === "signed_out" && req.signIn) {
        // The student signs in there, with a password or through school; onUpdated notices.
        const tab = await browser.tabs.create({ url: `${GS_ORIGIN}/login`, active: true, openerTabId: attempt.returnTo?.tabId });
        if (tab.id === undefined) return { ok: false, error: "internal" };
        await saveAttempt(id, { ...attempt, tabId: tab.id });
      } else {
        await saveAttempt(id, { ...attempt, result: { state: "data", data: account } });
      }
      return { ok: true, attemptId: id };
    }

    case "gradescope.read": {
      const id = crypto.randomUUID();
      await saveAttempt(id, { kind: "gradescope", tabId: -1, launchUrl: "", startedAt: Date.now(), relaunches: 0, result: null });
      void readCourses(req.courses).then(async (pages) => {
        const attempt = await getAttempt(id);
        if (attempt && !attempt.result) await saveAttempt(id, { ...attempt, result: { state: "data", data: { pages } } });
      });
      return { ok: true, attemptId: id };
    }

    case "capture.poll": {
      const attempt = await getAttempt(req.attemptId);
      if (!attempt) return { ok: true, state: "unknown" };
      let result: PollResult;
      if (attempt.result) {
        result = attempt.result;
      } else if (isExpired(attempt.startedAt)) {
        result = { state: "timeout" };
        await closeTab(attempt.tabId, attempt.returnTo);
      } else {
        return { ok: true, state: "pending" };
      }
      // A result is handed out once, then forgotten.
      await dropAttempt(req.attemptId, attempt);
      return { ok: true, ...result };
    }

    case "capture.cancel": {
      const attempt = await getAttempt(req.attemptId);
      if (attempt) {
        await dropAttempt(req.attemptId, attempt);
        if (!attempt.result) await closeTab(attempt.tabId, attempt.returnTo);
      }
      return { ok: true, state: "closed" };
    }
  }
}

export default defineBackground(() => {
  const allowed = new Set(__CFPP_ORIGINS__);

  browser.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
    const origin = senderOrigin(sender);
    if (!allowed.has(origin)) {
      sendResponse({ ok: false, error: "forbidden" } satisfies Response);
      return false;
    }
    const req = parseRequest(msg);
    if (!req) {
      sendResponse({ ok: false, error: "bad_request" } satisfies Response);
      return false;
    }
    handle(req, sender)
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false, error: "internal" } satisfies Response));
    return true; // the answer comes asynchronously
  });

  // WebWork every 30 minutes, even with no Cheesefork++ tab open (backgroundSync).
  const ensureAlarm = async () => {
    if (!(await browser.alarms.get(SYNC_ALARM))) await browser.alarms.create(SYNC_ALARM, { periodInMinutes: SYNC_PERIOD_MIN, delayInMinutes: 1 });
    if (!(await browser.alarms.get(GS_ALARM))) await browser.alarms.create(GS_ALARM, { periodInMinutes: GS_ALARM_MIN, delayInMinutes: 5 });
  };
  browser.runtime.onInstalled.addListener(() => void ensureAlarm());
  browser.runtime.onStartup.addListener(() => void ensureAlarm());
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SYNC_ALARM) void backgroundSync();
    if (alarm.name === GS_ALARM) void backgroundGradescope();
  });

  // The launch.php response that carries the token. Observe only: nothing is blocked or changed.
  browser.webRequest.onHeadersReceived.addListener(
    (details) => {
      if (details.tabId < 0 || !isLaunchRequest(details.url)) return undefined;
      const link = tokenLinkFromHeaders(details.responseHeaders);
      if (!link) return undefined;
      void (async () => {
        const found = await attemptForTab(details.tabId);
        if (!found || found.attempt.result) return;
        await saveAttempt(found.id, { ...found.attempt, result: { state: "link", link } });
        await closeTab(details.tabId, found.attempt.returnTo);
      })();
      return undefined;
    },
    {
      urls: ["https://*.technion.ac.il/admin/tool/mobile/launch.php*", ...(__CFPP_ALLOW_FIXTURE__ ? ["http://localhost/admin/tool/mobile/launch.php*"] : [])],
      types: ["main_frame"],
    },
    ["responseHeaders"],
  );

  // The GR++ page script found the calendar link: accepted only from the tab a GR++ attempt opened.
  browser.runtime.onMessage.addListener((msg, sender) => {
    const m = msg as { type?: unknown; link?: unknown } | null;
    const tabId = sender.tab?.id;
    if (sender.id !== browser.runtime.id || m?.type !== "grpp.found" || tabId === undefined) return undefined;
    const link = parseGrppLink(m.link, { allowFixture: __CFPP_ALLOW_FIXTURE__ });
    if (!link) return undefined;
    void (async () => {
      const found = await attemptForTab(tabId);
      if (!found || found.attempt.result || found.attempt.kind !== "grpp") return;
      await saveAttempt(found.id, { ...found.attempt, result: { state: "link", link } });
      await closeTab(tabId, found.attempt.returnTo);
    })();
    return undefined;
  });

  // The CheeseFork page script: is this the tab we opened, then the link it found (or why not).
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    const m = msg as CheeseforkReport | { type: "cheesefork.asked" } | null;
    const tabId = sender.tab?.id;
    if (sender.id !== browser.runtime.id || tabId === undefined) return undefined;
    if (m?.type !== "cheesefork.asked" && m?.type !== "cheesefork.found" && m?.type !== "cheesefork.none") return undefined;
    void (async () => {
      const found = await attemptForTab(tabId);
      const semester = found?.attempt.kind === "cheesefork" && !found.attempt.result ? found.attempt.semester : undefined;
      if (m.type === "cheesefork.asked") return sendResponse(semester !== undefined);
      sendResponse(null);
      if (!found || !semester) return;
      let result: Attempt["result"];
      if (m.type === "cheesefork.none") {
        result = { state: "data", data: { reason: m.reason === "empty" ? "empty" : "failed" } };
      } else {
        const read = readCheeseforkLink(m.link, semester, { allowFixture: __CFPP_ALLOW_FIXTURE__ });
        result = read?.state === "link" ? read : { state: "data", data: { reason: read ? "other_semester" : "failed" } };
      }
      await saveAttempt(found.id, { ...found.attempt, result });
      await closeTab(tabId, found.attempt.returnTo);
    })();
    return true; // the answer comes asynchronously
  });

  // The Technion sign-in sometimes ends on Moodle's home page: open the launch link again.
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.status !== "complete") return;
    void (async () => {
      const found = await attemptForTab(tabId);
      if (!found || found.attempt.result || found.attempt.kind !== "moodle") return;
      if (!shouldRelaunch(tab.url, found.attempt.launchUrl, found.attempt.relaunches)) return;
      await saveAttempt(found.id, { ...found.attempt, relaunches: found.attempt.relaunches + 1 });
      await browser.tabs.update(tabId, { url: found.attempt.launchUrl });
    })();
  });

  // Gradescope sign-in: once a page of theirs loads in that tab and /account opens, the student is in.
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.status !== "complete" || !tab.url?.startsWith(`${GS_ORIGIN}/`)) return;
    void (async () => {
      const found = await attemptForTab(tabId);
      if (!found || found.attempt.result || found.attempt.kind !== "gradescope") return;
      const account = await readAccount().catch((): AccountRead => ({ state: "signed_out" }));
      if (account.state === "signed_out") return;
      const attempt = await getAttempt(found.id);
      if (!attempt || attempt.result) return;
      await saveAttempt(found.id, { ...attempt, result: { state: "data", data: account } });
      await closeTab(tabId, attempt.returnTo);
    })();
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void (async () => {
      const found = await attemptForTab(tabId);
      if (!found || found.attempt.result) return;
      await saveAttempt(found.id, { ...found.attempt, result: { state: "closed" } });
    })();
  });
});
