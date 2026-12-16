import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * M1 flows as dev user noa, against the fixture feeds (fake 99xxxx courses).
 * Needs `next dev` with ALLOW_DEV_LOGIN=1, `npm run fixtures`, and noa's feeds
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
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/api/auth/dev-login?as=noa");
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
  await page.getByRole("button", { name: /^(ביטול|Undo)$/ }).click();
  expect((await deleted).status()).toBe(204);
});

test("peek opens on click and closes with Esc; the item page and settings pass axe", async ({ page }) => {
  await page.locator(".cfpp-draggable").first().click();
  const peek = page.getByRole("dialog");
  await expect(peek).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(peek).toBeHidden();

  const id = await page.locator(".cfpp-draggable[data-ref-kind=assignment]").first().getAttribute("data-ref-id");
  await page.goto(`/app/a/${id}`);
  await expect(page.getByRole("tablist")).toBeVisible();
  expect(await axe(page)).toEqual([]);

  await page.goto("/app/settings#feeds");
  await expect(page.locator("#feeds")).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test("settings: the floating rail shows one section at a time and deep-links by hash", async ({ page }) => {
  await page.goto("/app/settings");
  const rail = page.getByRole("navigation").filter({ has: page.locator("a[href='#privacy']") });
  await expect(page.locator("#account")).toBeVisible();
  await expect(page.locator("#feeds")).toHaveCount(0);
  await rail.locator("a[href='#courses']").click();
  await expect(page.locator("#courses")).toBeVisible();
  await expect(page.locator("#account")).toHaveCount(0);
  await expect(rail.locator("a[href='#courses']")).toHaveAttribute("aria-current", "page");
  expect(await axe(page)).toEqual([]);
  await page.goBack();
  await expect(page.locator("#account")).toBeVisible();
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
