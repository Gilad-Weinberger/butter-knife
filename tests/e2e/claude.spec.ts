import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * The approval page and Settings → Plugins → Claude, as dev user john. Supabase's OAuth server
 * is not involved: its answers are faked in the browser, so nothing is approved or changed.
 * SHOTS=<folder> also saves screenshots.
 */
const CLIENT = "33333333-3333-4333-8333-333333333333";
const json = (data: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(status < 400 ? { data, meta: { requestId: "e2e" } } : { error: data, meta: { requestId: "e2e" } }),
});
const consent = { kind: "consent", appName: "Claude", redirectHost: "claude.ai", local: false, email: "john@dev.cfpp.local" };

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`);
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};

for (const look of [
  { name: "he-light", locale: "he", dark: false, width: 1280, allow: "אישור" },
  { name: "en-dark-phone", locale: "en", dark: true, width: 375, allow: "Allow" },
]) {
  test.describe(look.name, () => {
    test.beforeEach(async ({ page, context }) => {
      await page.setViewportSize({ width: look.width, height: 860 });
      await page.goto("/api/auth/dev-login?as=john");
      await context.addCookies([{ name: "NEXT_LOCALE", value: look.locale, url: new URL(page.url()).origin }]);
      if (look.dark) await page.emulateMedia({ colorScheme: "dark" });
    });

    test("approval page", async ({ page }) => {
      await page.route("**/api/v1/oauth/authorizations/*", (r) => r.fulfill(json({ ...consent, appName: "Claude Code", redirectHost: "localhost:54212", local: true })));
      await page.goto("/oauth/consent?authorization_id=abcdefgh1234");
      const allow = page.getByRole("button", { name: look.allow, exact: true });
      await expect(allow).toBeVisible({ timeout: 30_000 });
      await shot(page, `consent-${look.name}`);
      expect(await noSideScroll(page)).toBe(true);
      expect(await axe(page)).toEqual([]);

      let sent: unknown;
      await page.route("**/decision", (r) => ((sent = r.request().postDataJSON()), r.fulfill(json({ redirectUrl: "https://claude.ai/api/mcp/auth_callback?code=x" }))));
      await page.route("https://claude.ai/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "back in Claude" }));
      await allow.click();
      await page.waitForURL("https://claude.ai/**");
      expect(sent).toEqual({ approve: true });
    });

    test("approval page problems", async ({ page }) => {
      await page.route("**/api/v1/oauth/authorizations/*", (r) => r.fulfill(json({ code: "forbidden", message: "x" }, 403)));
      await page.goto("/oauth/consent?authorization_id=abcdefgh1234");
      await expect(page.locator("main").getByRole("alert")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("button", { name: look.allow, exact: true })).toHaveCount(0);
      await shot(page, `blocked-${look.name}`);
      expect(await axe(page)).toEqual([]);
    });

    test("plugin page: connect, connected, disconnect", async ({ page }) => {
      let grants = [{ clientId: CLIENT, appName: "Claude", grantedAt: "2026-12-23T10:00:00Z" }];
      await page.route("**/api/v1/oauth/grants", (r) => r.fulfill(json(grants)));
      await page.route(`**/api/v1/oauth/grants/${CLIENT}`, (r) => ((grants = []), r.fulfill({ status: 204 })));
      await page.goto("/app/settings#plugins");
      const row = page.locator('a[href="#plugins/claude"]');
      const moodle = page.locator('a[href="#plugins/moodle"]');
      const mcpSide = page.locator('a[href="#plugins/mcp"]');
      await expect(moodle).toBeVisible({ timeout: 30_000 });
      await expect(mcpSide).toBeVisible();
      await expect(row).toHaveCount(0);
      await shot(page, `sites-${look.name}`);
      expect(await noSideScroll(page)).toBe(true);
      await mcpSide.click();
      await expect(mcpSide).toHaveAttribute("aria-current", "page");
      await expect(row).toBeVisible();
      await expect(moodle).toHaveCount(0);
      // The dark block slides under the picked side.
      const block = mcpSide.locator("xpath=../span");
      await expect
        .poll(async () => {
          const [a, b] = [await block.boundingBox(), await mcpSide.boundingBox()];
          return a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.width - b.width)) : Infinity;
        })
        .toBeLessThan(1);
      expect(await axe(page)).toEqual([]);
      await shot(page, `plugins-${look.name}`);
      await row.click();
      await expect(page.locator("code").first()).toHaveText(/\/api\/mcp$/);
      await shot(page, `claude-${look.name}`);
      expect(await noSideScroll(page)).toBe(true);
      expect(await axe(page)).toEqual([]);

      const connection = page.locator("li", { hasText: "Claude" }).filter({ has: page.getByRole("button") });
      await connection.getByRole("button").click();
      await connection.getByRole("group").getByRole("button").first().click();
      await expect(connection).toHaveCount(0);
    });
  });
}

test("signed out: the approval page goes through login and comes back", async ({ page }) => {
  await page.goto("/oauth/consent?authorization_id=abcdefgh1234");
  await page.waitForURL(/\/login\?next=/, { timeout: 30_000 });
  expect(new URL(page.url()).searchParams.get("next")).toBe("/oauth/consent?authorization_id=abcdefgh1234");
});

test("the list hides Claude until it is offered", async ({ page }) => {
  await page.goto("/api/auth/dev-login?as=john");
  await page.route("**/api/v1/oauth/grants", (r) => r.fulfill(json([])));
  await page.route("**/api/v1/me", async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    body.data.flags = {};
    await r.fulfill({ response: res, json: body });
  });
  await page.goto("/app/settings#plugins");
  await expect(page.locator('a[href="#plugins/moodle"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('a[href="#plugins/claude"]')).toHaveCount(0);
  await expect(page.locator('a[href="#plugins/mcp"]')).toHaveCount(0);
});
