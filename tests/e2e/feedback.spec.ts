import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * The feedback page, its navbar link and the bell, as dev user john. Every feedback, notification
 * and admin answer is faked in the browser: nothing is written, and no question is ever opened
 * (that would notify every real student). SHOTS=<folder> also saves screenshots.
 */
const texts = (l: string) => JSON.parse(readFileSync(`messages/${l}.json`, "utf8"));
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();

type Obj = Record<string, unknown>;
const request = (n: number, o: Obj = {}) => ({ id: uuid(n), title: `Request ${n}`, body: null, status: "open", votes: 10 - (n % 10), comments: 0, publishedAt: ago(n), mine: false, voted: false, images: [], ...o });
const bug = (n: number, o: Obj = {}) => ({ id: uuid(n), body: `Bug ${n}`, page: "/app", status: "new", createdAt: ago(n % 10), images: [], ...o });
const comment = (n: number, o: Obj = {}) => ({ id: n, authorName: "Dana Levi", body: `Comment ${n}`, createdAt: ago(100 - n / 10), mine: false, ...o });
const opts = [
  { id: "o1", he: "בוקר", en: "Morning" },
  { id: "o2", he: "ערב", en: "Evening" },
  { id: "o3", he: "לילה", en: "Night" },
];
const Q = {
  single: { id: uuid(101), kind: "single", promptHe: "מתי הכי נוח ללמוד?", promptEn: "When do you study best?", options: opts },
  multiple: { id: uuid(102), kind: "multiple", promptHe: "אילו שעות פנויות?", promptEn: "Which hours are free?", options: opts },
  text: { id: uuid(103), kind: "text", promptHe: "מה חסר באתר?", promptEn: "What is missing?", options: [] },
};
const NEWS = [
  { id: 9, kind: "question", createdAt: ago(1), read: false, questionId: Q.single.id, promptHe: Q.single.promptHe, promptEn: Q.single.promptEn },
  { id: 8, kind: "request_status", createdAt: ago(5), read: false, requestId: uuid(1), title: "Dark mode", status: "planned" },
  { id: 7, kind: "deadline_moved", createdAt: ago(30), read: true, assignmentId: uuid(50), title: "HW 3", courseNameHe: "אלגוריתמים", courseNameEn: "Algorithms", from: ago(1), to: ago(-90) },
];

/** One gray pixel. */
const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOor6//DwAFgwKAt3kM5wAAAABJRU5ErkJggg==", "base64");

interface World {
  role?: string;
  feed?: ReturnType<typeof request>[];
  unpublished?: ReturnType<typeof request>[];
  /** Of the one request the test opens. */
  comments?: ReturnType<typeof comment>[];
  questions?: Obj[];
  news?: typeof NEWS | Obj[];
  pending?: number;
  adminRequests?: Record<string, Obj[]>;
  adminQuestions?: Obj[];
  results?: Obj;
  bugs?: Obj[];
  adminBugs?: Record<string, Obj[]>;
  /** Return a response to answer a call differently. */
  on?: (method: string, path: string, body: unknown) => { status: number; code?: string } | undefined;
}
interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

async function fake(page: Page, w: World = {}) {
  const calls: Call[] = [];
  const ok = (r: Route, data: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify({ data, meta: { requestId: "e2e" } }) });
  const fail = (r: Route, status: number, code = "internal") => r.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { code, message: "x" }, meta: { requestId: "e2e" } }) });
  if (w.role) {
    await page.route("**/api/v1/me", async (r) => {
      const res = await r.fetch();
      const json = await res.json();
      json.data.role = w.role;
      await r.fulfill({ response: res, json });
    });
  }
  await page.route(/\/api\/v1\/(feedback|notifications|admin)(\/|\?|$)/, async (r) => {
    const url = new URL(r.request().url());
    const method = r.request().method();
    const path = url.pathname.replace("/api/v1", "");
    const body = r.request().postData() ? r.request().postDataJSON() : null;
    calls.push({ method, path, query: url.searchParams, body });
    const forced = w.on?.(method, path, body);
    if (forced) return fail(r, forced.status, forced.code);
    const at = `${method} ${path}`;
    if (at === "GET /notifications") {
      const items = (w.news ?? []) as { read: boolean }[];
      return ok(r, { items, unread: items.filter((n) => !n.read).length, openQuestions: (w.questions ?? []).length });
    }
    if (at === "POST /notifications/read") {
      const b = body as { ids?: number[]; upToId?: number };
      w.news = ((w.news ?? []) as { id: number; read: boolean }[]).map((n) => ((b.ids ? b.ids.includes(n.id) : n.id <= b.upToId!) ? { ...n, read: true } : n));
      return r.fulfill({ status: 204 });
    }
    if (at === "GET /feedback/requests") {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const all = w.feed ?? [];
      return ok(r, { items: all.slice(offset, offset + 30), nextOffset: all.length > offset + 30 ? offset + 30 : null, unpublished: offset ? [] : (w.unpublished ?? []) });
    }
    if (at === "POST /feedback/requests") return ok(r, { id: uuid(900) }, 201);
    if (method === "GET" && /^\/feedback\/requests\/[^/]+$/.test(path)) {
      const found = (w.feed ?? []).find((x) => path.endsWith(x.id));
      return found ? ok(r, found) : fail(r, 404, "not_found");
    }
    if (path.endsWith("/comments")) {
      if (method === "POST") {
        const made = comment(500 + calls.length, { body: (body as { body: string }).body, authorName: "John", mine: true, createdAt: new Date().toISOString() });
        w.comments = [...(w.comments ?? []), made];
        return ok(r, { id: made.id, createdAt: made.createdAt }, 201);
      }
      const rest = (w.comments ?? []).filter((c) => c.id > Number(url.searchParams.get("after")));
      return ok(r, { items: rest.slice(0, 50), nextAfter: rest.length > 50 ? rest[49]!.id : null });
    }
    if (method === "DELETE" && path.includes("/comments/")) {
      w.comments = (w.comments ?? []).filter((c) => !path.endsWith(`/${c.id}`));
      return r.fulfill({ status: 204 });
    }
    if (at === "GET /feedback/questions") return ok(r, w.questions ?? []);
    if (method === "POST" && path.endsWith("/answer")) {
      w.questions = (w.questions ?? []).filter((q) => !path.includes(String(q.id)));
      return r.fulfill({ status: 204 });
    }
    if (method === "DELETE" && /^\/feedback\/requests\/[^/]+$/.test(path)) {
      w.unpublished = (w.unpublished ?? []).filter((x) => !path.endsWith(x.id));
      return r.fulfill({ status: 204 });
    }
    if (at === "GET /admin/feedback/summary") return ok(r, { pending: w.pending ?? 0, newBugs: (w.adminBugs?.new ?? []).length });
    if (at === "GET /feedback/bugs") return ok(r, w.bugs ?? []);
    if (path.startsWith("/feedback/images/")) return r.fulfill({ status: 200, contentType: "image/png", body: DOT });
    if (method === "DELETE" && path.startsWith("/feedback/bugs/")) {
      w.bugs = (w.bugs ?? []).filter((x) => !path.endsWith(String(x.id)));
      return r.fulfill({ status: 204 });
    }
    if (at === "GET /admin/feedback/bugs") return ok(r, { items: w.adminBugs?.[url.searchParams.get("status") ?? "new"] ?? [], nextOffset: null });
    if (method === "PATCH" && path.startsWith("/admin/feedback/bugs/")) {
      for (const k of Object.keys(w.adminBugs ?? {})) w.adminBugs![k] = w.adminBugs![k]!.filter((x) => !path.endsWith(String(x.id)));
      return r.fulfill({ status: 204 });
    }
    if (at === "GET /admin/feedback/requests") return ok(r, w.adminRequests?.[url.searchParams.get("status") ?? "pending"] ?? []);
    if (method === "PATCH" && path.startsWith("/admin/feedback/requests/")) {
      for (const k of Object.keys(w.adminRequests ?? {})) w.adminRequests![k] = w.adminRequests![k]!.filter((x) => !path.endsWith(String(x.id)));
      return r.fulfill({ status: 204 });
    }
    if (at === "GET /admin/feedback/questions") return ok(r, w.adminQuestions ?? []);
    if (path.endsWith("/results")) return ok(r, w.results);
    if (at === "POST /admin/feedback/questions" || (method === "PATCH" && path.startsWith("/admin/feedback/questions/"))) return ok(r, adminQuestion(200, "draft"), method === "POST" ? 201 : 200);
    return r.fulfill({ status: 204 });
  });
  const sent = (method: string, end: string) => calls.filter((c) => c.method === method && c.path.endsWith(end));
  return { calls, sent, w };
}
const adminQuestion = (n: number, status: string, o: Obj = {}) => ({ ...Q.single, id: uuid(n), status, createdAt: ago(9), openedAt: status === "draft" ? null : ago(8), closedAt: status === "closed" ? ago(2) : null, ...o });
const adminRequest = (n: number, status: string) => ({ ...request(n), status, authorName: "Dana", createdAt: ago(n) });

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`);
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const healthy = async (page: Page) => {
  expect(await noSideScroll(page)).toBe(true);
  expect(await axe(page)).toEqual([]);
};

for (const look of [
  { name: "he-light", locale: "he", dark: false, width: 1280 },
  { name: "en-dark-phone", locale: "en", dark: true, width: 375 },
]) {
  const m = texts(look.locale);
  const f = m.feedback;
  const n = m.notifications;
  const rtl = look.locale === "he";
  const phone = look.width < 640;

  test.describe(look.name, () => {
    test.beforeEach(async ({ page, context }) => {
      // Next's developer badge covers buttons on a phone. The real site has none.
      await context.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: "nextjs-portal{display:none}" }))));
      await page.setViewportSize({ width: look.width, height: 860 });
      await page.goto("/api/auth/dev-login?as=john");
      await context.addCookies([{ name: "NEXT_LOCALE", value: look.locale, url: new URL(page.url()).origin }]);
      if (look.dark) await page.emulateMedia({ colorScheme: "dark" });
    });
    const open = async (page: Page, hash = "") => {
      await page.goto(`/app/feedback${hash}`);
      await expect(page.locator("#feedback-title")).toBeVisible({ timeout: 30_000 });
    };
    const link = (page: Page) => page.locator('header a[href="/app/feedback"]');
    const bell = (page: Page) => page.locator("header summary").filter({ hasText: n.title });
    const popup = (page: Page) => page.locator("header details").filter({ has: page.locator("summary", { hasText: n.title }) }).locator("> div");
    const card = (page: Page, title: string) => page.locator("li").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

    test("navbar: sides and width", async ({ page }) => {
      await fake(page);
      await open(page);
      const menu = page.locator("header details").first();
      await expect(menu).toContainText("John"); // the header is only this full once the account loads
      const [a, b] = [await link(page).boundingBox(), await bell(page).boundingBox()];
      const mid = (x: { x: number; width: number }) => x.x + x.width / 2;
      if (rtl) expect(mid(a!)).toBeGreaterThan(mid(b!));
      else expect(mid(a!)).toBeLessThan(mid(b!));
      if (!phone) {
        expect(mid(a!) > look.width / 2).toBe(rtl);
        expect(mid(b!) < look.width / 2).toBe(rtl);
      }
      await page.setViewportSize({ width: 360, height: 780 });
      expect(await noSideScroll(page)).toBe(true);
      const parts = [menu, link(page), bell(page), page.locator('header a[href="/app"]')];
      const boxes = (await Promise.all(parts.map((x) => x.boundingBox()))).map((x) => ({ l: x!.x, r: x!.x + x!.width })).sort((x, y) => x.l - y.l);
      expect(boxes.every((x) => x.l >= 0 && x.r <= 360)).toBe(true);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.l, "nothing overlaps").toBeGreaterThanOrEqual(boxes[i - 1]!.r);
      await shot(page, `navbar-360-${look.name}`);
    });

    test("red dots", async ({ page }) => {
      const { w } = await fake(page, { questions: [Q.single], news: NEWS });
      await open(page);
      await expect(link(page).locator("[data-notify-dot]")).toBeVisible();
      await expect(bell(page).locator("[data-notify-dot]")).toBeVisible();
      w.questions = [];
      w.news = [];
      await page.reload();
      await expect(page.getByText(f.empty)).toBeVisible();
      await expect(page.locator("[data-notify-dot]")).toHaveCount(0);
    });

    test("bell: list, closing and reading", async ({ page }) => {
      const { sent } = await fake(page, { news: NEWS });
      await open(page);
      await bell(page).click();
      await expect(popup(page).getByRole("listitem")).toHaveCount(3);
      const box = (await popup(page).boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= look.width && box.y + box.height <= 860).toBe(true);
      await shot(page, `bell-${look.name}`);
      await healthy(page);
      await page.keyboard.press("Escape");
      await expect(popup(page)).toBeHidden();
      await expect(bell(page)).toBeFocused();
      await bell(page).click();
      await page.mouse.click(look.width / 2, 850); // below the popup: on phones it covers the title
      await expect(popup(page)).toBeHidden();
      expect(sent("POST", "/read")).toHaveLength(0);

      await bell(page).click();
      await popup(page).getByRole("link").nth(1).click();
      await expect(popup(page)).toBeHidden();
      await expect.poll(() => sent("POST", "/read").map((c) => c.body)).toEqual([{ ids: [8] }]);
      await expect(bell(page).locator("[data-notify-dot]")).toBeVisible();
      await bell(page).click();
      await popup(page).getByRole("button", { name: n.markAll }).click();
      await expect(bell(page).locator("[data-notify-dot]")).toHaveCount(0);
      expect(sent("POST", "/read").at(-1)!.body).toEqual({ upToId: 9 });
      await expect(popup(page).getByRole("link").nth(2)).toHaveAttribute("href", `/app/a/${uuid(50)}`);
    });

    test("bell: empty, and an error with retry", async ({ page }) => {
      let broken = true;
      await fake(page, { on: (_m, p) => (broken && p === "/notifications" ? { status: 400, code: "invalid" } : undefined) });
      await open(page);
      await bell(page).click();
      await expect(popup(page).getByRole("alert")).toBeVisible({ timeout: 20_000 });
      broken = false;
      await popup(page).getByRole("button", { name: m.common.retry }).click();
      await expect(popup(page).getByText(n.empty)).toBeVisible();
    });

    test("layout, statuses and unsafe text", async ({ page }) => {
      const nasty = "<img src=x onerror=window.__hit=1>";
      await fake(page, {
        questions: [Q.single],
        feed: [
          request(1, { title: "Dark mode", body: "a line\nanother", status: "planned", voted: true, votes: 42 }),
          request(2, { title: nasty, body: `${nasty} ${"x".repeat(400)}`, status: "in_progress" }),
          request(3, { title: "Finished thing", status: "done" }),
          request(4, { title: "Refused thing", status: "declined" }),
        ],
      });
      await open(page);
      await expect(card(page, nasty)).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined();
      const [side, feed] = [(await page.locator("[data-side]").boundingBox())!, (await page.locator("[data-feed]").boundingBox())!];
      if (phone) expect(side.y + side.height).toBeLessThanOrEqual(feed.y);
      else expect(side.x > feed.x).toBe(rtl);
      for (const t of ["Finished thing", "Refused thing"]) await expect(card(page, t).locator("button[aria-pressed]")).toBeDisabled();
      await expect(card(page, "Dark mode").locator("button[aria-pressed]")).toBeEnabled();
      expect((await card(page, "Finished thing").boundingBox())!.height, "a short card stays short").toBeLessThanOrEqual(116.5);
      const under = await card(page, "Finished thing").evaluate((li) => li.querySelector("[data-comments]")!.getBoundingClientRect().top - li.querySelector("button[aria-pressed]")!.getBoundingClientRect().bottom);
      expect(under, "the comment count is under the vote button").toBeGreaterThanOrEqual(0);
      await expect(card(page, "Finished thing").locator("[data-comments]")).toContainText("0");
      for (const title of ["Finished thing", nasty]) {
        // Measured in one go: the page still moves while it loads.
        const gap = await card(page, title).evaluate((li) => {
          const mid = (s: string) => ((r) => r.top + r.height / 2)(li.querySelector(s)!.getBoundingClientRect());
          return Math.abs(mid("time") - mid("[data-comments]"));
        });
        expect(gap, "date and comment count in one row").toBeLessThan(2);
      }
      for (const [title, status] of [["Dark mode", "planned"], [nasty, "in_progress"], ["Finished thing", "done"], ["Refused thing", "declined"]] as const) {
        await expect(card(page, title).locator(`[data-status=${status}]`)).toBeVisible();
        const inset = await card(page, title).evaluate((li) => {
          const [box, dot] = [li.getBoundingClientRect(), li.querySelector("[data-status]")!.getBoundingClientRect()];
          return { top: dot.top - box.top, left: dot.left - box.left, right: box.right - dot.right };
        });
        expect(rtl ? inset.right : inset.left, "dot in the top corner").toBeLessThan(16);
        expect(inset.top).toBeLessThan(16);
        await expect(card(page, title)).toContainText(f.status[status]);
      }
      for (const vote of await page.locator("[data-feed] button[aria-pressed]").all()) {
        const box = (await vote.boundingBox())!;
        expect(box.x >= 0 && box.x + box.width <= look.width, "vote box on screen").toBe(true);
        expect(box.x < look.width / 2, "vote box at the far edge").toBe(rtl);
      }
      await expect(page.locator("header details").first()).toContainText("John");
      await shot(page, `page-${look.name}`);
      await healthy(page);
    });

    const visit = async (page: Page, n = 1) => {
      await page.goto(`/app/feedback/${uuid(n)}`);
      await expect(page.locator("header details").first()).toContainText("John", { timeout: 30_000 });
    };
    const items = (page: Page) => page.locator("[data-comment-list]:visible > li");
    const heading = (page: Page, text: string) => page.getByRole("heading", { level: 2, name: text, exact: true });
    const nComments = (n: number) => (rtl ? `${n} תגובות` : `${n} comments`);

    test("the whole block opens the request, the vote button only votes", async ({ page }) => {
      await fake(page, { feed: [request(1, { title: "Dark mode", body: "At night", status: "planned", votes: 4, comments: 2 })], comments: [comment(1), comment(2)], unpublished: [request(2, { title: "Mine waiting", status: "pending", mine: true, publishedAt: null })] });
      await open(page);
      const c = card(page, "Dark mode");
      await expect(c.locator("[data-comments]")).toContainText("2");
      await expect(card(page, "Mine waiting").getByRole("link")).toHaveCount(0);
      const at = new RegExp(`/app/feedback/${uuid(1)}$`);
      const vote = c.locator("button[aria-pressed]");
      await vote.click();
      await expect(vote).toHaveText("5");
      await expect(page).toHaveURL(/\/app\/feedback$/);
      const back = page.getByRole("link", { name: f.backToFeed });
      for (const target of ["p", "[data-status]", "[data-comments]"]) {
        await c.locator(target).first().scrollIntoViewIfNeeded(); // "Report a bug" pushed the list down on phones
        const box = (await c.locator(target).first().boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // where a finger lands, whatever is on top
        await expect(page, target).toHaveURL(at);
        await expect(heading(page, nComments(2))).toBeVisible();
        await back.click();
        await expect(page).toHaveURL(/\/app\/feedback$/);
        await expect(c).toBeVisible();
      }
      await c.getByRole("link").focus();
      await shot(page, `block-focus-${look.name}`);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(at);
    });

    test("request page: layout, unsafe text and counts", async ({ page }) => {
      const nasty = "<img src=x onerror=window.__hit=1>";
      await fake(page, {
        feed: [request(1, { title: "Dark mode", body: "a line\nanother", status: "planned", votes: 4, comments: 3 })],
        comments: [comment(1), comment(2, { authorName: "נועם כהן", body: `${nasty}\n${"x".repeat(300)}` }), comment(3, { authorName: "John", mine: true })],
      });
      await open(page);
      await card(page, "Dark mode").getByRole("link").click();
      await expect(items(page)).toHaveCount(3);
      await expect(items(page).nth(0)).toContainText("Dana Levi");
      await expect(items(page).nth(1)).toContainText(nasty);
      expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined();
      const details = page.locator("[data-request]:visible");
      await expect(details).toContainText(f.status.planned);
      const [frame, dot] = [(await details.boundingBox())!, (await details.locator("[data-status]").boundingBox())!];
      expect(rtl ? frame.x + frame.width - dot.x - dot.width : dot.x - frame.x, "dot in the top corner").toBeLessThan(16);
      expect(dot.y - frame.y).toBeLessThan(16);
      const [side, list] = [(await details.boundingBox())!, (await items(page).first().boundingBox())!];
      if (phone) expect(side.y + side.height).toBeLessThanOrEqual(list.y);
      else expect(side.x > list.x).toBe(rtl);
      await expect(items(page).getByRole("button", { name: f.delete, exact: true })).toHaveCount(1);
      await expect(page.locator("form:visible")).toContainText("John");
      await shot(page, `request-${look.name}`);
      await healthy(page);

      await details.locator("button[aria-pressed]").click();
      await expect(details.locator("button[aria-pressed]")).toHaveText("5");
      await page.getByLabel(f.writeComment).fill("One more");
      await page.locator("form:visible").getByRole("button", { name: f.send, exact: true }).click();
      await expect(heading(page, nComments(4))).toBeVisible();
      await page.getByRole("link", { name: f.backToFeed }).click();
      await expect(card(page, "Dark mode").locator("[data-comments]")).toContainText("4");
      await expect(card(page, "Dark mode").locator("button[aria-pressed]")).toHaveText("5");
    });

    test("writing a comment", async ({ page }) => {
      let answer: { status: number; code: string } | undefined = { status: 429, code: "rate_limited" };
      const { sent } = await fake(page, { feed: [request(1)], on: (meth, p) => (meth === "POST" && p.endsWith("/comments") ? answer : undefined) });
      await visit(page);
      await expect(page.getByText(f.noComments)).toBeVisible();
      await healthy(page);
      const box = page.getByLabel(f.writeComment);
      const send = page.locator("form:visible").getByRole("button", { name: f.send, exact: true });
      await expect(send).toBeDisabled();
      await box.fill("  \n ");
      await expect(send).toBeDisabled();
      await box.fill(" Yes please\nsoon ");
      await send.click();
      await expect(page.getByText(f.tooMany)).toBeVisible();
      await expect(box).toHaveValue(" Yes please\nsoon ");
      answer = undefined;
      const before = sent("POST", "/comments").length;
      await send.dblclick();
      await expect(items(page)).toHaveCount(1);
      await expect(items(page)).toContainText("John");
      await expect(box).toHaveValue("");
      await expect(page.getByText(f.commentSent)).toBeAttached();
      expect(sent("POST", "/comments").slice(before).map((c) => c.body)).toEqual([{ body: "Yes please\nsoon" }]);
      await box.fill("x".repeat(900));
      await expect(page.getByText("900 / 1000")).toBeVisible();
    });

    test("more comments, and mine once", async ({ page }) => {
      await fake(page, { feed: [request(1, { comments: 60 })], comments: Array.from({ length: 60 }, (_, i) => comment(i + 1)) });
      await visit(page);
      await expect(items(page)).toHaveCount(50);
      await page.getByLabel(f.writeComment).fill("Mine");
      await page.locator("form:visible").getByRole("button", { name: f.send, exact: true }).click();
      await expect(items(page)).toHaveCount(51);
      await page.getByRole("button", { name: f.more }).click();
      await expect(items(page)).toHaveCount(61);
      await expect(items(page).nth(50)).toContainText("Comment 51");
      await expect(items(page).last()).toContainText("Mine");
      await expect(page.getByRole("button", { name: f.more })).toHaveCount(0);
    });

    for (const role of ["user", "admin"]) {
      test(`deleting a comment as ${role}`, async ({ page }) => {
        const { sent, calls } = await fake(page, { role, feed: [request(1, { comments: 3 })], comments: [comment(1), comment(2, { mine: true }), comment(3)] });
        await visit(page);
        await expect(items(page)).toHaveCount(3);
        const bins = items(page).getByRole("button", { name: f.delete, exact: true });
        await expect(bins).toHaveCount(role === "admin" ? 3 : 1);
        await bins.first().click();
        const popup = page.getByRole("dialog", { name: f.delete, exact: true });
        await expect(popup).toContainText(role === "admin" ? "Comment 1" : "Comment 2");
        await healthy(page);
        await popup.getByRole("button", { name: f.deleteConfirm }).click();
        await expect(items(page)).toHaveCount(2);
        await expect(heading(page, nComments(2))).toBeFocused();
        await expect(page.getByText(f.commentDeleted)).toBeVisible();
        expect(sent("DELETE", role === "admin" ? "/admin/feedback/comments/1" : "/feedback/comments/2")).toHaveLength(1);
        expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
      });
    }

    test("a request that is gone, and an error with retry", async ({ page }) => {
      let broken = false;
      const { w } = await fake(page, { feed: [request(2)], on: (_m, p) => (broken && p.endsWith(uuid(2)) ? { status: 400, code: "invalid" } : undefined) });
      await visit(page, 1);
      await expect(page.getByText(f.gone)).toBeVisible();
      await expect(page.locator("form:visible")).toHaveCount(0);
      await healthy(page);
      broken = true;
      await visit(page, 2);
      await expect(page.getByRole("alert").filter({ hasText: m.common.error })).toBeVisible();
      broken = false;
      await page.getByRole("button", { name: m.common.retry }).click();
      await expect(page.getByRole("heading", { name: "Request 2" })).toBeVisible();
      // Deleted while someone writes: sending fails, and the page says why.
      w.on = (meth) => (meth === "POST" ? { status: 404, code: "not_found" } : undefined);
      w.feed = [];
      await page.getByLabel(f.writeComment).fill("Too late");
      await page.locator("form:visible").getByRole("button", { name: f.send, exact: true }).click();
      await expect(page.getByText(f.gone)).toBeVisible();
    });

    test("deleting my published request from its page", async ({ page }) => {
      const { sent } = await fake(page, { feed: [request(1, { title: "Dark mode", mine: true })] });
      await visit(page);
      await page.locator("[data-request]:visible").getByRole("button", { name: f.delete, exact: true }).click();
      await page.getByRole("dialog", { name: f.delete, exact: true }).getByRole("button", { name: f.deleteConfirm }).click();
      await expect(page).toHaveURL(/\/app\/feedback$/);
      await expect(page.getByText(f.deleted).filter({ visible: true })).toBeVisible(); // the page left behind stays in the DOM, hidden
      expect(sent("DELETE", uuid(1))).toHaveLength(1);
    });

    test("voting", async ({ page }) => {
      let broken = false;
      const { sent } = await fake(page, { feed: [request(1, { title: "Dark mode", votes: 4 })], on: (_m, p) => (broken && p.endsWith("/vote") ? { status: 500 } : undefined) });
      await open(page);
      const vote = card(page, "Dark mode").locator("button[aria-pressed]");
      await vote.click();
      await expect(vote).toHaveAttribute("aria-pressed", "true");
      await expect(vote).toHaveText("5");
      await expect(vote).toBeEnabled();
      await vote.click();
      await expect(vote).toHaveText("4");
      await expect(vote).toBeEnabled();
      expect([sent("PUT", "/vote").length, sent("DELETE", "/vote").length]).toEqual([1, 1]);
      broken = true;
      await vote.click();
      await expect(page.getByText(m.common.error)).toBeVisible({ timeout: 15_000 });
      await expect(vote).toHaveText("4");
      await expect(vote).toHaveAttribute("aria-pressed", "false");
    });

    test("views, sorting and more pages", async ({ page }) => {
      const feed = Array.from({ length: 40 }, (_, i) => request(i + 1));
      feed[30] = feed[29]!; // the pages shifted: the same request on both
      const { sent } = await fake(page, { feed });
      await open(page);
      await expect(page.locator("[data-feed] > li")).toHaveCount(30);
      await page.getByRole("button", { name: f.more }).click();
      await expect(page.locator("[data-feed] > li")).toHaveCount(39);
      await expect(page.getByRole("button", { name: f.more })).toHaveCount(0);
      await page.getByRole("button", { name: f.view.planned, exact: true }).click();
      await page.getByRole("button", { name: f.sort.new, exact: true }).click();
      await expect.poll(() => sent("GET", "/feedback/requests").at(-1)!.query.toString()).toBe("view=planned&sort=new&offset=0");
    });

    test("suggesting a feature", async ({ page }) => {
      let answer: { status: number; code: string } | undefined = { status: 429, code: "rate_limited" };
      const { sent } = await fake(page, { on: (meth, p) => (meth === "POST" && p === "/feedback/requests" ? answer : undefined) });
      await open(page);
      const opener = page.getByRole("button", { name: f.suggest });
      await opener.click();
      const dialog = page.getByRole("dialog");
      const send = dialog.getByRole("button", { name: f.send, exact: true });
      await expect(dialog.getByLabel(f.titleLabel)).toBeFocused();
      await shot(page, `suggest-${look.name}`);
      await healthy(page);
      await dialog.getByLabel(f.titleLabel).fill(" ab ");
      await send.click();
      await expect(dialog.getByRole("alert")).toBeVisible();
      expect(sent("POST", "/requests")).toHaveLength(0);
      await dialog.getByLabel(f.titleLabel).fill("  Dark mode ");
      await dialog.getByLabel(f.bodyLabel).fill("At night");
      await send.click();
      await expect(dialog.getByText(f.tooMany)).toBeVisible();
      // Closing keeps what was typed, and focus goes back to the button.
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
      await opener.click();
      await expect(dialog.getByLabel(f.bodyLabel)).toHaveValue("At night");
      answer = undefined;
      const before = sent("POST", "/requests").length;
      await send.dblclick();
      await expect(dialog).toBeHidden();
      await expect(page.getByText(f.sent)).toBeVisible();
      expect(sent("POST", "/requests").slice(before).map((c) => c.body)).toEqual([{ title: "Dark mode", body: "At night", images: [] }]);
    });

    test("my unpublished requests", async ({ page }) => {
      const { sent } = await fake(page, { unpublished: [request(1, { title: "Mine waiting", status: "pending", mine: true, publishedAt: null }), request(2, { title: "Mine hidden", status: "hidden", mine: true, publishedAt: null })] });
      await open(page);
      await expect(card(page, "Mine waiting")).toContainText(f.status.pending);
      await expect(card(page, "Mine hidden")).toContainText(f.status.hidden);
      await healthy(page);
      // The bin sits in the bottom corner at the line's end: left in Hebrew, right in English.
      for (const title of ["Mine waiting", "Mine hidden"]) {
        const box = (await card(page, title).boundingBox())!;
        const bin = (await card(page, title).getByRole("button", { name: f.delete, exact: true }).boundingBox())!;
        const tag = (await card(page, title).getByText(title === "Mine waiting" ? f.status.pending : f.status.hidden, { exact: true }).boundingBox())!;
        const gap = rtl ? bin.x - box.x : box.x + box.width - bin.x - bin.width;
        expect(gap).toBeCloseTo(20, 0);
        expect(box.y + box.height - bin.y - bin.height).toBeCloseTo(20, 0);
        expect(Math.abs(bin.y + bin.height / 2 - tag.y - tag.height / 2)).toBeLessThan(2);
      }
      if (process.env.SHOTS) await card(page, "Mine waiting").screenshot({ path: `${process.env.SHOTS}/${look.name}-bin.png` });
      await card(page, "Mine waiting").getByRole("button", { name: f.delete, exact: true }).click();
      const popup = page.getByRole("dialog", { name: f.delete, exact: true });
      await expect(popup).toContainText("Mine waiting");
      await expect(popup.getByRole("button", { name: f.cancel, exact: true })).toBeFocused();
      await healthy(page);
      await popup.getByRole("button", { name: f.cancel, exact: true }).click();
      await expect(popup).toBeHidden();
      expect(sent("DELETE", uuid(1))).toHaveLength(0);
      await card(page, "Mine waiting").getByRole("button", { name: f.delete, exact: true }).click();
      await card(page, "Mine waiting").getByRole("button", { name: f.deleteConfirm }).click();
      await expect(card(page, "Mine waiting")).toHaveCount(0);
      expect(sent("DELETE", uuid(1))).toHaveLength(1);
    });

    test("answering our questions", async ({ page }) => {
      const { sent } = await fake(page, { questions: [Q.single, Q.multiple, Q.text] });
      await open(page);
      const q = page.locator("[data-side] section").first();
      const send = q.getByRole("button", { name: f.send, exact: true });
      const counter = (i: number) => f.counter.replace("{n}", String(i)).replace("{total}", "3");
      await expect(q).toContainText(counter(1));
      await expect(send).toBeDisabled();
      await q.getByRole("radio").nth(1).check();
      await shot(page, `question-${look.name}`);
      await healthy(page);
      await send.click();
      await expect(q).toContainText(counter(2));
      await expect(q.locator("[data-question]")).toBeFocused();
      await expect(page.getByText(f.thanks).first()).toBeAttached();
      await expect(send).toBeDisabled();
      await q.getByRole("checkbox").nth(0).check();
      await q.getByRole("checkbox").nth(2).check();
      await send.click();
      await expect(q).toContainText(counter(3));
      await q.getByRole("textbox").fill("   ");
      await expect(send).toBeDisabled();
      await q.getByRole("textbox").fill("A map");
      await send.click();
      await expect(page.locator("[data-question]")).toHaveCount(0);
      await expect(page.locator("#feedback-title")).toBeFocused();
      await expect(link(page).locator("[data-notify-dot]")).toHaveCount(0);
      expect(sent("POST", "/answer").map((c) => c.body)).toEqual([{ optionIds: ["o2"] }, { optionIds: ["o1", "o3"] }, { text: "A map" }]);
    });

    test("skipping, and a question that just closed", async ({ page }) => {
      let closed = false;
      const { sent, w } = await fake(page, { questions: [Q.single, Q.text], on: (_m, p) => (closed && p.endsWith("/answer") ? { status: 409, code: "conflict" } : undefined) });
      await open(page);
      await page.getByRole("button", { name: f.skip, exact: true }).click();
      await expect(page.locator("[data-question]")).toHaveText(rtl ? Q.text.promptHe : Q.text.promptEn);
      expect(sent("POST", "/answer")[0]?.body).toEqual({ skip: true });
      closed = true;
      w.questions = [];
      await page.getByRole("button", { name: f.skip, exact: true }).click();
      await expect(page.getByText(f.questionClosed)).toBeVisible();
      await expect(page.locator("[data-question]")).toHaveCount(0);
    });

    test("students can't reach Manage", async ({ page }) => {
      const { calls } = await fake(page, { feed: [request(1)] });
      await open(page, "#manage");
      await expect(card(page, "Request 1")).toBeVisible();
      await expect(page.locator('a[href="#manage"]')).toHaveCount(0);
      expect(calls.filter((c) => c.path.startsWith("/admin"))).toEqual([]);
    });

    test("Manage: requests", async ({ page }) => {
      const { sent } = await fake(page, {
        role: "admin",
        pending: 2,
        adminRequests: { pending: [adminRequest(1, "pending"), adminRequest(2, "pending")], open: [adminRequest(3, "open")] },
      });
      await open(page, "#manage");
      await expect(link(page).locator("[data-notify-dot]")).toBeVisible();
      await expect(card(page, "Request 1")).toContainText("Dana");
      await healthy(page);
      await card(page, "Request 1").getByRole("button", { name: f.manage.approve, exact: true }).click();
      await expect(card(page, "Request 1")).toHaveCount(0);
      await card(page, "Request 2").getByRole("button", { name: f.manage.reject, exact: true }).click();
      await expect(card(page, "Request 2")).toHaveCount(0);
      await card(page, "Request 3").getByRole("combobox").selectOption("planned");
      await expect(card(page, "Request 3")).toHaveCount(0);
      expect([1, 2, 3].map((i) => sent("PATCH", uuid(i))[0]?.body)).toEqual([{ status: "open" }, { status: "hidden" }, { status: "planned" }]);
    });

    test("pictures: small in the list, all on the request's page", async ({ page }) => {
      await fake(page, { feed: [request(1, { images: [uuid(301), uuid(302), uuid(303)] })] });
      await open(page);
      await expect(card(page, "Request 1").locator("img")).toHaveCount(1);
      await expect(card(page, "Request 1")).toContainText("+2");
      await shot(page, `pictures-${look.name}`);
      await healthy(page);
      await page.goto(`/app/feedback/${uuid(1)}`);
      await expect(page.locator('main img[src*="/feedback/images/"]')).toHaveCount(3);
      await shot(page, `pictures-page-${look.name}`);
      await healthy(page);
    });

    test("pictures of an unsent report are still there after another page", async ({ page }) => {
      await fake(page, {});
      await page.route("**/api/v1/feedback/images", async (r) => {
        await new Promise((done) => setTimeout(done, 1500)); // still uploading while the page is left
        await r.fulfill({ status: 201, json: { data: { id: uuid(301), width: 1, height: 1 }, meta: { requestId: "e2e" } } });
      });
      await open(page);
      const report = page.getByRole("button", { name: f.bug.report, exact: true });
      await report.click();
      const form = page.locator("dialog[open]");
      await form.getByRole("textbox").fill("The bin is stuck");
      await form.locator('input[type="file"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: readFileSync("public/butterknife-logo.png") });
      await expect(form.locator("img")).toHaveCount(1);
      await page.keyboard.press("Escape");
      await page.locator('a[href="/app"]').first().click();
      await expect(page).toHaveURL(/\/app$/);
      await page.goBack();
      await report.click();
      await expect(form.getByRole("textbox")).toHaveValue("The bin is stuck");
      await expect.poll(() => form.locator("img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
      await expect(form.locator('button[type="submit"]')).toBeEnabled();
    });

    test("my bug reports", async ({ page }) => {
      const { sent } = await fake(page, { bugs: [bug(401, { body: "<b>Broken</b> calendar" }), bug(402, { status: "fixed" })] });
      await open(page);
      const mine = page.locator("li").filter({ hasText: "<b>Broken</b> calendar" });
      await expect(mine).toBeVisible();
      await shot(page, `my-bugs-${look.name}`);
      await healthy(page);
      await mine.getByRole("button", { name: f.bug.delete, exact: true }).click();
      await mine.getByRole("button", { name: f.bug.deleteConfirm }).click();
      await expect(mine).toHaveCount(0);
      expect(sent("DELETE", uuid(401))).toHaveLength(1);
    });

    test("Manage: bugs", async ({ page }) => {
      const { sent } = await fake(page, { role: "admin", adminBugs: { new: [bug(401, { browser: "Chrome 140, Windows", reporterName: "Dana", images: [uuid(301)] })] } });
      await open(page, "#manage");
      await expect(link(page).locator("[data-notify-dot]")).toBeVisible();
      const one = page.locator("li").filter({ hasText: "Bug 401" });
      await expect(one).toContainText("Dana");
      await expect(one).toContainText("Chrome 140");
      await one.scrollIntoViewIfNeeded();
      await shot(page, `manage-bugs-${look.name}`);
      await healthy(page);
      await one.getByRole("combobox").selectOption("fixed");
      await expect(one).toHaveCount(0);
      expect(sent("PATCH", uuid(401))[0]?.body).toEqual({ status: "fixed" });
    });

    test("Manage: questions and results", async ({ page }) => {
      const { sent } = await fake(page, {
        role: "admin",
        adminQuestions: [adminQuestion(201, "draft", { promptHe: "טיוטה", promptEn: "The draft" }), adminQuestion(202, "open", { promptHe: "פתוחה", promptEn: "The open one" })],
        results: { answered: 4, skipped: 1, counts: { o2: 3, o1: 1 }, texts: [] },
      });
      await open(page, "#manage");
      const draft = card(page, rtl ? "טיוטה" : "The draft");
      const live = card(page, rtl ? "פתוחה" : "The open one");
      await draft.getByRole("button", { name: f.manage.open, exact: true }).click();
      await expect(draft).toContainText(f.manage.openNote);
      expect(sent("POST", "/open")).toHaveLength(0);
      await draft.getByRole("button", { name: f.manage.openConfirm }).click(); // the fake answers: nothing is opened
      await expect.poll(() => sent("POST", "/open").length).toBe(1);
      await draft.getByRole("button", { name: f.manage.deleteDraft, exact: true }).click();
      await draft.getByRole("button", { name: f.manage.deleteDraftConfirm }).click();
      await expect.poll(() => sent("DELETE", uuid(201)).length).toBe(1);
      await live.getByRole("button", { name: f.manage.close, exact: true }).click();
      await live.getByRole("button", { name: f.manage.closeConfirm }).click();
      await expect.poll(() => sent("POST", "/close").length).toBe(1);

      await live.getByRole("button", { name: f.manage.results, exact: true }).click();
      await expect(live.locator("[data-results] > li")).toContainText(["3 · 75%", "1 · 25%", "0 · 0%"]);
      await live.scrollIntoViewIfNeeded();
      await shot(page, `results-${look.name}`);

      await page.getByRole("button", { name: f.manage.newQuestion }).click();
      const form = page.getByRole("form", { name: f.manage.newQuestion });
      const save = form.getByRole("button", { name: f.manage.saveDraft });
      await expect(save).toBeDisabled();
      const label = (t: string, i: number) => form.getByLabel(t.replace("{n}", String(i)), { exact: true });
      await form.getByLabel(f.manage.promptHe).fill("שאלה חדשה?");
      await label(f.manage.optionHe, 1).fill("כן");
      await expect(save).toBeDisabled();
      await label(f.manage.optionHe, 2).fill("לא");
      await expect(save).toBeEnabled();
      await form.getByLabel(f.manage.addEnglish).check();
      await expect(save).toBeDisabled();
      await form.getByLabel(f.manage.promptEn).fill("New question?");
      await label(f.manage.optionEn, 1).fill("Yes");
      await label(f.manage.optionEn, 2).fill("No");
      await form.scrollIntoViewIfNeeded();
      await shot(page, `editor-${look.name}`);
      await healthy(page);
      await save.dblclick();
      await expect(form).toHaveCount(0);
      expect(sent("POST", "/admin/feedback/questions").map((c) => c.body)).toEqual([{ kind: "single", promptHe: "שאלה חדשה?", promptEn: "New question?", options: [{ he: "כן", en: "Yes" }, { he: "לא", en: "No" }] }]);
    });

    test("Manage: text answers", async ({ page }) => {
      await fake(page, {
        role: "admin",
        adminQuestions: [adminQuestion(203, "closed", { kind: "text", options: [] })],
        results: { answered: 1, skipped: 0, counts: {}, texts: [{ text: "<b>A map</b>", createdAt: ago(3) }] },
      });
      await open(page, "#manage");
      await page.getByRole("button", { name: f.manage.results, exact: true }).click();
      await expect(page.getByText("<b>A map</b>")).toBeVisible();
      await healthy(page);
    });
  });
}

test("guests see neither control", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("header")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header a[href="/app/feedback"]')).toHaveCount(0);
  await expect(page.locator("header details")).toHaveCount(0);
});
