import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Search, the assignment popup, its files and submitting, as dev user john. Every answer about Moodle
 * is faked in the browser, so nothing is uploaded or handed in anywhere, and no status changes.
 */
const texts = (l: string) => JSON.parse(readFileSync(`messages/${l}.json`, "utf8"));
const TITLE = "Wet HW 1";
const HOMEWORK = { reason: null, url: "http://localhost:4010/mod/assign/view.php?id=1", maxFiles: 2, maxBytes: null, extensions: null, late: false, team: false, statement: null, current: null };
type Call = { method: string; path: string; headers: Record<string, string>; body: string | null };

/** The site's own answer, or null when the test ended meanwhile. */
const real = async (r: Route) => {
  try {
    return await (await r.fetch()).json();
  } catch {
    return null;
  }
};
async function fakeMoodle(page: Page, over: { homework?: object; files?: object; saved?: (id: string) => object; submit?: object | "cut" } = {}) {
  const calls: Call[] = [];
  const data = (d: unknown) => ({ json: { data: d, meta: { requestId: "e2e" } } });
  await page.route("**/api/v1/feeds", async (r) => {
    const json = await real(r);
    if (!json) return;
    json.data = [...json.data.filter((f: { kind: string }) => f.kind !== "moodle_ws"), { ...json.data[0], id: "00000000-0000-4000-8000-000000000001", kind: "moodle_ws", status: "ok" }];
    await r.fulfill({ json });
  });
  // Loaded with the page. Empty by default: the popup asks by itself.
  const none = { files: {}, missing: [] };
  let filled = false;
  await page.route("**/api/v1/assignments/files", async (r) => {
    calls.push({ method: r.request().method(), path: "all", headers: {}, body: null });
    if (!over.saved) return r.fulfill(data(none));
    const list = await (await r.request().frame().page().request.get("/api/v1/assignments")).json();
    const id = list.data.items.find((i: { title: string }) => i.title === TITLE).id as string;
    filled ||= r.request().method() === "POST";
    return r.fulfill(data(filled ? { files: { [id]: over.saved(id) }, missing: [] } : { files: {}, missing: [id] }));
  });
  // Another test may ignore this assignment for a moment: they share one student.
  await page.route(/\/api\/v1\/assignments\/[0-9a-f-]{36}$/, async (r) => {
    const json = await real(r);
    if (!json) return;
    json.data.status = "not_started";
    await r.fulfill({ json });
  });
  await page.route(/\/api\/v1\/assignments\/[^/]+\/moodle/, async (r) => {
    const q = r.request();
    const path = new URL(q.url()).pathname.replace(/.*\/moodle/, "");
    calls.push({ method: q.method(), path, headers: q.headers(), body: path === "/uploads" ? null : q.postData() });
    if (path === "") return r.fulfill(data({ ...HOMEWORK, ...over.homework }));
    if (path === "/files" && q.method() === "PUT") return r.fulfill({ status: 204 });
    if (path === "/files")
      return r.fulfill(
        data({
          available: true,
          courseUrl: "http://localhost:4010/course/view.php?id=1",
          chosen: null,
          files: [{ key: "k".repeat(32), name: "Sheet 6.pdf", size: 240_000, origin: "found" }],
          items: q.url().includes("all=1") ? [{ id: 5, name: "Sheet 5", section: "Homework", folder: false }, { id: 6, name: "Sheet 6", section: "Homework", folder: false }] : [],
          ...over.files,
        }),
      );
    if (path === "/uploads") {
      const n = calls.filter((c) => c.path === "/uploads").length;
      return r.fulfill({ status: 201, ...data({ receipt: `receipt-${n}`, files: [] }) });
    }
    if (path === "/submit") return over.submit === "cut" ? r.abort() : r.fulfill(data({ state: "done", at: new Date().toISOString(), url: null, ...over.submit }));
    return r.fulfill({ status: 404, json: {} });
  });
  return calls;
}
async function healthy(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).include('[role="dialog"], dialog[open]').analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
}
const file = (name: string, size = 1000) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.alloc(size, "a") });

for (const look of [
  { name: "he-light", locale: "he", dark: false, width: 1280 },
  { name: "en-dark-phone", locale: "en", dark: true, width: 390 },
]) {
  const m = texts(look.locale);

  test.describe(look.name, () => {
    test.beforeEach(async ({ page, context }) => {
      // Next's developer badge covers buttons on a phone. The real site has none.
      await context.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: "nextjs-portal{display:none}" }))));
      await page.setViewportSize({ width: look.width, height: 860 });
      await page.goto("/api/auth/dev-login?as=john");
      await context.addCookies([{ name: "NEXT_LOCALE", value: look.locale, url: new URL(page.url()).origin }]);
      if (look.dark) await page.emulateMedia({ colorScheme: "dark" });
    });
    /** Finds the assignment with the search, which opens its popup. */
    const openPopup = async (page: Page) => {
      test.slow(); // the database is far away, and sometimes takes seconds
      await page.goto("/app");
      await page.locator("header button[aria-keyshortcuts]").click();
      await page.getByRole("combobox").fill("wet 1");
      await page.getByRole("option").filter({ hasText: TITLE }).click();
      const popup = page.getByRole("dialog", { name: TITLE });
      await expect(popup.getByRole("button", { name: m.item.submitToMoodle })).toBeVisible({ timeout: 20_000 });
      return popup;
    };

    test("search opens the popup; its files and choosing another", async ({ page }) => {
      const calls = await fakeMoodle(page);
      const popup = await openPopup(page);
      const chip = popup.getByRole("link", { name: /Sheet 6/ });
      await expect(chip).toHaveAttribute("target", "_blank");
      await expect(chip).toHaveAttribute("href", /\/moodle\/files\/k{32}$/);
      await expect(popup.getByText(m.files.found)).toBeVisible();
      await healthy(page);
      await popup.getByRole("button", { name: m.files.notThis }).click();
      const chooser = page.getByRole("dialog", { name: m.files.chooseTitle });
      await chooser.getByRole("searchbox").fill("5");
      await expect(chooser.getByRole("radio")).toHaveCount(2); // Sheet 5, and none of these
      await healthy(page);
      await chooser.getByRole("radio", { name: "Sheet 5" }).check();
      await chooser.getByRole("button", { name: m.files.save }).click();
      await expect(chooser).toBeHidden();
      expect(calls.find((c) => c.method === "PUT")?.body).toBe('{"moduleIds":[5]}');
      await expect(popup).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
    });

    test("files are there before the popup opens, also of homework without a list", async ({ page }) => {
      const saved = () => ({ available: true, courseUrl: "http://localhost:4010/course/view.php?id=1", chosen: null, items: [], files: [{ key: "s".repeat(32), name: "Ready.pdf", size: 10, origin: "found" }] });
      const calls = await fakeMoodle(page, { saved });
      await page.goto("/app");
      // Read with the page, then filled in once. A refresh may read it again.
      const lists = () => calls.filter((c) => c.path === "all").map((c) => c.method);
      await expect.poll(lists).toContain("POST");
      expect(lists()[0]).toBe("GET");
      expect(lists().filter((m) => m === "POST")).toHaveLength(1);
      const popup = await openPopup(page);
      await expect(popup.getByRole("link", { name: /Ready/ })).toBeVisible();
      expect(calls.filter((c) => c.path === "/files")).toEqual([]);
    });

    test("choose, review, submit", async ({ page }) => {
      const calls = await fakeMoodle(page, { homework: { statement: "My own work", late: true, current: { status: "submitted", files: [{ name: "old.pdf", size: 5 }], modifiedAt: null } } });
      const popup = await openPopup(page);
      await popup.getByRole("button", { name: m.item.submitToMoodle }).click();
      const go = popup.getByRole("button", { name: m.submit.continue, exact: true });
      await expect(go).toBeDisabled();
      await popup.locator('input[type="file"]').setInputFiles([file("גיליון 6.pdf"), file("empty.txt", 0), file("big.zip", 4_000_001), file("b.c"), file("third.c")]);
      await expect(popup.getByRole("alert")).toContainText("empty.txt");
      await expect(popup.getByRole("alert")).toContainText("big.zip");
      await expect(popup.getByRole("alert")).toContainText("third.c");
      await healthy(page);
      await go.click();
      await expect(popup).toContainText("old.pdf");
      await expect(popup).toContainText(m.submit.late);
      const yes = popup.getByRole("button", { name: m.submit.yes });
      await expect(yes).toBeDisabled();
      await popup.getByRole("checkbox").check();
      await healthy(page);
      expect(calls.filter((c) => c.method === "POST")).toHaveLength(0); // nothing has left yet
      await yes.dblclick();
      await expect(popup.getByRole("status")).toBeVisible();
      await expect(popup.getByRole("button", { name: m.common.close, exact: true }).last()).toBeVisible();
      await healthy(page);
      const posts = calls.filter((c) => c.method === "POST");
      expect(posts.map((c) => c.path)).toEqual(["/uploads", "/uploads", "/submit"]);
      expect(posts.map((c) => c.headers["x-cfpp-receipt"])).toEqual([undefined, "receipt-1", undefined]);
      expect(decodeURIComponent(posts[0]!.headers["x-cfpp-file-name"]!)).toBe("גיליון 6.pdf");
      expect(JSON.parse(posts[2]!.body!)).toEqual({ receipt: "receipt-2", acceptStatement: true });
    });

    test("no clear answer is never shown as done, or sent again", async ({ page }) => {
      const calls = await fakeMoodle(page, { submit: "cut" });
      const popup = await openPopup(page);
      await popup.getByRole("button", { name: m.item.submitToMoodle }).click();
      await popup.locator('input[type="file"]').setInputFiles([file("a.pdf")]);
      await popup.getByRole("button", { name: m.submit.continue, exact: true }).click();
      await popup.getByRole("button", { name: m.submit.yes }).click();
      await expect(popup.getByRole("alert")).toContainText(m.submit.result.unconfirmed);
      await expect(popup.getByRole("link", { name: /Moodle/ }).last()).toHaveAttribute("href", HOMEWORK.url);
      expect(calls.filter((c) => c.path === "/submit")).toHaveLength(1);
    });

    test("a draft isn't called submitted, and a failed refresh doesn't take the screen away", async ({ page }) => {
      await fakeMoodle(page, { homework: { current: { status: "draft", files: [{ name: "old.pdf", size: 5 }], modifiedAt: null } } });
      const popup = await openPopup(page);
      await popup.getByRole("button", { name: m.item.submitToMoodle }).click();
      await expect(popup).toContainText(m.submit.alreadyDraft);
      await expect(popup).not.toContainText(m.submit.already);
      await popup.locator('input[type="file"]').setInputFiles([file("a.pdf")]);
      let failed = 0;
      await page.route(/\/api\/v1\/assignments\/[^/]+$/, (r) => (failed++, r.abort()));
      // Coming back to the tab after the answer is no longer fresh (30 s).
      await page.clock.install();
      await page.clock.fastForward(60_000);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
      await page.clock.runFor(20_000);
      await expect.poll(() => failed).toBeGreaterThan(2);
      await expect(popup).toContainText("a.pdf");
      await popup.getByRole("button", { name: m.submit.continue, exact: true }).click();
      await expect(popup).toContainText(m.submit.replacesDraft);
    });

    test("the reload button syncs Moodle, the calendar before the files", async ({ page }) => {
      test.skip(look.width < 1000, "the sidebar is behind a button there");
      await fakeMoodle(page);
      const synced: string[] = [];
      const kinds = new Map<string, string>();
      page.on("response", async (r) => {
        if (new URL(r.url()).pathname === "/api/v1/feeds") for (const f of (await r.json().catch(() => null))?.data ?? []) kinds.set(f.id, f.kind);
      });
      await page.route("**/api/v1/feeds/*/refresh", (r) => {
        synced.push(new URL(r.request().url()).pathname.split("/").at(-2)!);
        return r.fulfill({ json: { data: { id: synced.at(-1), kind: "moodle", mask: "", semester: null, status: "ok" }, meta: { requestId: "e2e" } } });
      });
      await page.goto("/app");
      await page.getByRole("button", { name: m.sidebar.refreshSources }).click();
      await expect.poll(() => synced.map((id) => kinds.get(id)).filter((k) => k?.startsWith("moodle"))).toEqual(["moodle", "moodle_ws"]);
    });

    test("what can't be sent from here opens in Moodle", async ({ page }) => {
      await fakeMoodle(page, { homework: { reason: "closed" } });
      const popup = await openPopup(page);
      await popup.getByRole("button", { name: m.item.submitToMoodle }).click();
      await expect(popup.getByText(m.submit.reason.closed)).toBeVisible();
      await expect(popup.locator('input[type="file"]')).toHaveCount(0);
      await healthy(page);
      await popup.getByRole("button", { name: m.submit.back, exact: true }).click();
      await expect(popup.getByText(m.files.found)).toBeVisible();
    });
  });
}
