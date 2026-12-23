import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * M1 flows as dev user john, against the fixture feeds (fake 99xxxx courses).
 * Needs `next dev` with ALLOW_DEV_LOGIN=1, `npm run fixtures`, and john's feeds
 * connected (see docs/ingestion.md). Drag + undo writes one work block and deletes it.
 */
test.describe.configure({ mode: "serial" });

const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};

async function axe(page: Page) {
  // Cards fade in: measured halfway, their text looks too pale.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/api/auth/dev-login?as=john");
  await page.goto("/app");
  // Generous: the first hit on `next dev` compiles the route.
  await expect(page.locator(".cfpp-draggable").first()).toBeVisible({ timeout: 30_000 });
});

test("home: sidebar + calendar, no serious axe violations, no console errors", async ({ page }) => {
  const errors = errorsOf(page);
  await page.reload();
  await expect(page.locator("#calendar")).toBeVisible();
  await expect(page.locator(".cfpp-draggable").first()).toBeInViewport();
  expect(await axe(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("the calendar's hours scroll with the keyboard", async ({ page }) => {
  const area = page.locator("#calendar [data-scroll-area]");
  await expect(area).toHaveCount(1);
  await expect(area).toHaveAttribute("tabindex", "0");
  await area.focus();
  const top = () => area.evaluate((el) => el.scrollTop);
  await page.keyboard.press("Home");
  await expect.poll(top).toBe(0);
  await page.keyboard.press("End");
  await expect.poll(top).toBeGreaterThan(0);

  // On a short screen the other views scroll too.
  await page.setViewportSize({ width: 1280, height: 480 });
  for (const n of [2, 3]) {
    await page.locator("#calendar button[aria-pressed]").nth(n).click();
    if (n === 2) await expect(area).toHaveCount(1);
    expect(await axe(page)).toEqual([]);
  }
});

test("drag a card onto the calendar, then undo", async ({ page }) => {
  const card = page.locator(".cfpp-draggable").first();
  const target = page.locator("#calendar").getByText("13:00", { exact: true }).first();
  const c = (await card.boundingBox())!;
  const lane = (await page.locator("#calendar .cfpp-today").first().boundingBox())!;
  const t = (await target.boundingBox())!;
  const created = page.waitForResponse((r) => r.url().endsWith("/api/v1/work-blocks") && r.request().method() === "POST");
  await page.mouse.move(c.x + c.width / 2, c.y + 20);
  await page.mouse.down();
  await page.mouse.move(lane.x + lane.width / 2, t.y + 12, { steps: 30 });
  await page.mouse.up();
  expect((await created).status()).toBe(201);

  const deleted = page.waitForResponse((r) => r.url().includes("/api/v1/work-blocks/") && r.request().method() === "DELETE");
  // Scheduling is confirmed quietly (no toast on screen): Ctrl+Z undoes it.
  // The undo is ready just after the response, so press until it is taken.
  let undone = false;
  void deleted.then(() => (undone = true), () => {});
  await expect(async () => {
    if (!undone) await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    expect(undone).toBe(true);
  }).toPass({ timeout: 2_900 });
  expect((await deleted).status()).toBe(204);
});

test("peek opens on click and closes with Esc; the item page and settings pass axe", async ({ page }) => {
  // The title, not the card's middle: a card with parts has its own links there.
  await page.locator(".cfpp-draggable .cfpp-card-open").first().click();
  const peek = page.getByRole("dialog");
  await expect(peek).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(peek).toBeHidden();

  const id = await page.locator(".cfpp-draggable[data-ref-kind=assignment]").first().getAttribute("data-ref-id");
  await page.goto(`/app/a/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
  expect(await axe(page)).toEqual([]);

  await page.goto("/app/settings#plugins");
  await expect(page.locator("#plugins a[href='#plugins/moodle']")).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test("settings: the floating rail shows one section at a time and deep-links by hash", async ({ page }) => {
  await page.goto("/app/settings");
  const rail = page.getByRole("navigation").filter({ has: page.locator("a[href='#privacy']") });
  await expect(page.locator("#account")).toBeVisible();
  await expect(page.locator("#plugins")).toHaveCount(0);
  await rail.locator("a[href='#courses']").click();
  await expect(page.locator("#courses")).toBeVisible();
  await expect(page.locator("#account")).toHaveCount(0);
  await expect(rail.locator("a[href='#courses']")).toHaveAttribute("aria-current", "page");
  expect(await axe(page)).toEqual([]);
  await page.goBack();
  await expect(page.locator("#account")).toBeVisible();
});

test("settings: a plugin opens its own page, Back returns to the list, old links still work", async ({ page }) => {
  await page.goto("/app/settings#plugins");
  await page.locator("#plugins a[href='#plugins/moodle']").click();
  const heading = page.locator("#plugins-title");
  await expect(heading).toHaveText("Moodle");
  await expect(heading).toBeFocused();
  expect(await axe(page)).toEqual([]);
  await page.goBack();
  await expect(page.locator("#plugins a[href='#plugins/cheesefork']")).toBeVisible();
  await page.goto("/app");
  await page.goto("/app/settings#status");
  await expect(heading).toHaveText("Moodle");
});

test("calendar: lessons show their room with a pin, cards carry an icon", async ({ page }) => {
  await expect(page.locator(".cfpp-ev.course-tint svg.lucide-map-pin").first()).toBeVisible();
  await expect(page.locator(".cfpp-card-open > span[aria-hidden]").first()).not.toBeEmpty();
  await expect(page.locator("header select")).toHaveCount(0); // no semester picker
});

test("T returns to today after paging with the arrow keys", async ({ page }) => {
  const today = page.locator("#calendar .cfpp-today-header");
  await expect(today).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await expect(today).toHaveCount(0);
  await page.keyboard.press("t");
  await expect(today).toHaveCount(1);
});

test.describe("sidebar", () => {
  const sidebar = (page: Page) => page.getByRole("complementary").filter({ has: page.getByRole("toolbar") });
  const pill = (page: Page, name: RegExp) => sidebar(page).getByRole("toolbar").getByRole("button", { name });

  test("each filter pill's count matches the cards it shows", async ({ page }) => {
    for (const name of [/^(Unplanned|לא מתוכנן):/, /^(Next 7 days|7 הימים הקרובים):/]) {
      const p = pill(page, name);
      const count = Number(await p.locator("span").last().innerText());
      await p.click();
      await expect(p).toHaveAttribute("aria-pressed", "true");
      await expect(sidebar(page).locator("article")).toHaveCount(count);
    }
    await pill(page, /^(All|הכול):/).click();
  });

  test("the card whose peek is open is marked current", async ({ page }) => {
    const card = sidebar(page).locator(".cfpp-draggable").first();
    await card.locator(".cfpp-card-open").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(card).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("Escape");
    await expect(card).not.toHaveAttribute("aria-current", "true");
  });

  test("collapses to the rail and back, and resizes by dragging its edge", async ({ page }) => {
    await page.getByRole("button", { name: /^(Collapse sidebar|כיווץ סרגל הצד)$/ }).click();
    const expand = page.getByRole("button", { name: /^(Expand sidebar|הרחבת סרגל הצד)$/ });
    await expect(expand).toBeVisible();
    await expect(page.getByRole("toolbar")).toBeHidden();
    await expand.click();
    await expect(page.getByRole("toolbar")).toBeVisible();

    const handle = page.getByRole("separator", { name: /^(Resize sidebar|שינוי רוחב סרגל הצד)$/ });
    const panel = sidebar(page);
    const before = (await panel.boundingBox())!.width;
    const h = (await handle.boundingBox())!;
    const rtl = (await page.locator("html").getAttribute("dir")) === "rtl";
    const y = h.y + h.height / 2;
    await page.mouse.move(h.x + h.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 + (rtl ? -100 : 100), y, { steps: 10 });
    await page.mouse.up();
    await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(before + 60);

    // Dragging the edge almost to the panel's start folds it to the rail.
    const h2 = (await handle.boundingBox())!;
    const p2 = (await panel.boundingBox())!;
    await page.mouse.move(h2.x + h2.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(rtl ? p2.x + p2.width - 50 : p2.x + 50, y, { steps: 10 });
    await page.mouse.up();
    await expect(expand).toBeVisible();
    // Reset for the other tests: double-click restores the default width.
    await handle.dblclick();
    await expect(page.getByRole("toolbar")).toBeVisible();
  });

  test("ignore moves a card to Ignored and off the calendar; restore brings it back", async ({ page }) => {
    const card = sidebar(page).locator(".cfpp-draggable").first();
    const id = (await card.getAttribute("data-ref-id"))!;
    const byId = sidebar(page).locator(`article[data-ref-id="${id}"]`);
    const saved = () => page.waitForResponse((r) => r.url().includes(`/${id}/state`) && r.request().method() === "PATCH");
    // Deadlines around now: the first card is the most urgent one, so its deadline falls in here.
    // The API answers at most 62 days.
    const onCalendar = async () => {
      const day = 86_400_000;
      const qs = new URLSearchParams({ from: new Date(Date.now() - 20 * day).toISOString(), to: new Date(Date.now() + 40 * day).toISOString(), layers: "deadline,block" });
      const res = await page.request.get(`/api/v1/calendar?${qs}`);
      expect(res.ok()).toBe(true);
      const { data } = (await res.json()) as { data: { items: Array<{ refId: string | null }> } };
      return data.items.some((i) => i.refId === id);
    };
    expect(await onCalendar()).toBe(true);

    let done = saved();
    await byId.first().getByRole("button", { name: /^(Change status|שינוי סטטוס)/ }).click();
    await page.getByRole("menuitem", { name: /^(Ignore|התעלמות)/ }).click();
    expect((await done).ok()).toBe(true);

    const ignored = pill(page, /^(Ignored|לא רלוונטי):/);
    await expect(ignored).toBeVisible();
    await ignored.click();
    await expect(byId).toHaveCount(1);
    expect(await onCalendar()).toBe(false);

    done = saved();
    await byId.getByRole("button", { name: /^(Change status|שינוי סטטוס)/ }).click();
    await page.getByRole("menuitem", { name: /^(Restore|שחזור)/ }).click();
    expect((await done).ok()).toBe(true);
    await expect(sidebar(page).getByRole("toolbar").getByRole("button", { name: /^(All|הכול):/ })).toHaveAttribute("aria-pressed", "true");
    expect(await onCalendar()).toBe(true);
  });
});
