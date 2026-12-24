import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** The theme follows the profile and the computer, as dev user john. Reading and saving the profile are faked: his own never changes. */
const m = JSON.parse(readFileSync("messages/en.json", "utf8"));
type Theme = "light" | "dark" | "system";

async function fakeProfile(page: Page, theme: Theme) {
  const w = { theme, saved: [] as Theme[], fail: false, down: false, slow: 0, holdOther: null as Promise<void> | null };
  await page.route("**/api/v1/me", async (r) => {
    const patch = r.request().method() === "PATCH" ? (r.request().postDataJSON() as { theme?: Theme }) : null;
    const theme = w.theme;
    if (w.down && !patch) return r.fulfill({ status: 500, json: {} });
    if (patch && !patch.theme) await w.holdOther;
    if (patch?.theme) {
      await new Promise((done) => setTimeout(done, w.slow));
      if (w.fail) return r.fulfill({ status: 500, json: {} });
      w.theme = patch.theme;
      w.saved.push(patch.theme);
    }
    // The site's own answer, or nothing when the test ended meanwhile.
    const json = await page.request.get("/api/v1/me").then((x) => x.json()).catch(() => null);
    if (!json) return;
    json.data.theme = patch && !patch.theme ? theme : w.theme;
    await r.fulfill({ json });
  });
  return w;
}
const html = (page: Page) => page.locator("html");
const choice = (page: Page, theme: Theme) => page.locator("#account").getByRole("button", { name: m.shell.theme[theme], exact: true });
const settings = async (page: Page) => {
  await page.goto("/app/settings");
  await expect(choice(page, "dark")).toBeVisible({ timeout: 30_000 });
};

test.beforeEach(async ({ page, context }) => {
  test.slow();
  await page.goto("/api/auth/dev-login?as=john");
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: new URL(page.url()).origin }]);
  await page.emulateMedia({ colorScheme: "light" });
});

test("a theme saved on another device opens here, and stays after a reload", async ({ page }) => {
  await fakeProfile(page, "dark");
  await page.goto("/app");
  await expect(html(page)).toHaveAttribute("data-theme", "dark", { timeout: 30_000 });
  await page.reload({ waitUntil: "commit" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});

test("System follows the computer at once; Light does not", async ({ page }) => {
  await fakeProfile(page, "system");
  await settings(page);
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await choice(page, "light").click();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(300);
  await expect(html(page)).toHaveAttribute("data-theme", "light");
});

test("a choice that can't be saved goes back, with a message", async ({ page }) => {
  const w = await fakeProfile(page, "light");
  w.fail = true;
  w.slow = 300;
  await settings(page);
  await choice(page, "dark").click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(page.getByText(m.settings.saveFailed)).toBeVisible();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await expect(choice(page, "light")).toHaveAttribute("aria-pressed", "true");
});

test("two failed choices go back to the saved theme, not to the first one, even with the server down", async ({ page }) => {
  const w = await fakeProfile(page, "light");
  await settings(page);
  Object.assign(w, { fail: true, down: true, slow: 300 });
  await choice(page, "dark").click();
  await choice(page, "system").click();
  await expect(page.getByText(m.settings.saveFailed)).toHaveCount(2);
  await expect(choice(page, "light")).toHaveAttribute("aria-pressed", "true");
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("cfpp-theme"))).toBe("light");
});

test("a late answer to another setting doesn't bring the old theme back", async ({ page }) => {
  const w = await fakeProfile(page, "light");
  let release = () => {};
  w.holdOther = new Promise((done) => (release = done));
  await settings(page);
  await page.locator("#account").getByRole("button", { name: m.settings.genderOption.plural, exact: true }).click();
  await choice(page, "dark").click();
  await expect.poll(() => w.saved).toEqual(["dark"]);
  await page.waitForTimeout(1000); // the theme settles
  const late = page.waitForResponse((r) => r.url().endsWith("/api/v1/me") && r.request().method() === "PATCH");
  release();
  await late;
  await page.waitForTimeout(500);
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});

test("quick clicks are saved in order and end on the last", async ({ page }) => {
  const w = await fakeProfile(page, "system");
  w.slow = 400;
  await settings(page);
  await choice(page, "dark").click();
  await choice(page, "light").click();
  await choice(page, "dark").click();
  await expect.poll(() => w.saved).toEqual(["dark", "light", "dark"]);
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await page.waitForTimeout(1500); // the profile is read again
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(choice(page, "dark")).toHaveAttribute("aria-pressed", "true");
});

test("the user menu changes the theme too", async ({ page }) => {
  const w = await fakeProfile(page, "light");
  await settings(page);
  await page.locator("header summary").first().click();
  await page.locator("header details[open]").getByRole("button", { name: m.shell.theme.dark, exact: true }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => w.saved).toEqual(["dark"]);
});
