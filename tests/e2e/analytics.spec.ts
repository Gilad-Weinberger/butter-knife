import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Usage counts, as dev user john (docs/analytics.md). His profile answers are changed in the browser
 * only and saves are faked, so nothing is written. With POSTHOG_KEY set on the server, the page
 * counts really reach PostHog, marked env = development.
 */
const texts = (l: string) => JSON.parse(readFileSync(`messages/${l}.json`, "utf8"));

async function open(page: Page, path: string, prefs: Record<string, unknown>) {
  const counted: Array<Record<string, unknown>> = [];
  const saved: unknown[] = [];
  const outside: string[] = [];
  const errors: string[] = [];
  let extra = prefs;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("request", (r) => {
    if (/posthog/i.test(new URL(r.url()).hostname)) outside.push(r.url());
    if (r.url().endsWith("/api/v1/events")) counted.push(r.postDataJSON());
  });
  await page.goto("/api/auth/dev-login?as=john");
  let base: { data: { prefs: Record<string, unknown> } } | null = null;
  await page.route("**/api/v1/me", async (r) => {
    if (r.request().method() === "PATCH") {
      const body = r.request().postDataJSON();
      saved.push(body);
      extra = { ...extra, ...body.prefs };
    } else {
      const real = await r.fetch().catch(() => null);
      if (!real) return; // the test ended meanwhile
      base = await real.json();
    }
    await r.fulfill({ json: { ...base, data: { ...base?.data, prefs: { ...base?.data.prefs, ...extra } } } });
  });
  await page.goto(path);
  return { counted, saved, outside, errors };
}

for (const locale of ["en", "he"]) {
  test.describe(locale, () => {
    const t = texts(locale);
    test.beforeEach(({ context, baseURL }) => context.addCookies([{ name: "NEXT_LOCALE", value: locale, url: baseURL! }]));

    test("the notice shows until it is closed", async ({ page }) => {
      const seen = await open(page, "/app", { analytics: true, analyticsNoticeSeen: false });
      const notice = page.getByRole("region", { name: t.analyticsNotice.label });
      await expect(notice).toBeVisible({ timeout: 30_000 });
      await expect(notice).toContainText(t.analyticsNotice.body);
      const { violations } = await new AxeBuilder({ page }).include("section[aria-label]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/notice-${locale}.png` });
      await notice.getByRole("button", { name: t.analyticsNotice.close }).click();
      await expect(notice).toBeHidden();
      expect(seen.saved).toEqual([{ prefs: { analyticsNoticeSeen: true } }]);
      await page.goto("/app/settings");
      await expect(page.locator("#account")).toBeVisible();
      await expect(notice).toBeHidden();
      expect(seen.errors).toEqual([]);
    });

    test("pages are counted by name, to our server only, until it is turned off", async ({ page }) => {
      const seen = await open(page, "/app", { analytics: true, analyticsNoticeSeen: true });
      await expect.poll(() => seen.counted, { timeout: 30_000 }).toContainEqual({ event: "page_viewed", page: "calendar" });
      const reply = page.waitForResponse((r) => r.url().endsWith("/api/v1/events"));
      await page.goto("/app/settings#privacy");
      expect((await reply).status()).toBe(204);
      const toggle = page.getByRole("switch", { name: t.settings.analytics });
      await expect(toggle).toBeChecked();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/switch-${locale}.png` });
      await toggle.click();
      await expect(toggle).not.toBeChecked();
      expect(seen.saved).toEqual([{ prefs: { analytics: false } }]);

      const before = seen.counted.length;
      await page.goto("/app/feedback");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1000);
      expect(seen.counted.length).toBe(before);
      expect(seen.outside).toEqual([]);
      expect(seen.errors).toEqual([]);
    });
  });
}
