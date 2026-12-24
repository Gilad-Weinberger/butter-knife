import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The public legal pages and the sign-up line. No account needed, and nothing is written. */
const DOCS = { privacy: ["מדיניות פרטיות", "Privacy Policy"], terms: ["תנאי שימוש", "Terms of Service"], integrity: ["יושרה אקדמית", "Academic integrity"] } as const;

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`);
}

for (const [doc, [he, en]] of Object.entries(DOCS)) {
  test(`/${doc}: switching language works back and forth, twice`, async ({ page }) => {
    await page.goto(`/${doc}`);
    for (let round = 0; round < 2; round++) {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(he);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await page.getByRole("link", { name: "English" }).click();
      await expect(page).toHaveURL(new RegExp(`/${doc}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(en);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await page.getByRole("link", { name: "עברית" }).click();
    }
  });

  for (const theme of ["light", "dark"] as const) {
    test(`/${doc}: accessible, and nothing overflows on a phone (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      for (const locale of ["he", "en"]) {
        for (const size of [{ width: 1280, height: 900 }, { width: 360, height: 740 }]) {
          await page.setViewportSize(size);
          await page.goto(`/${locale}/${doc}`);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          expect(await axe(page)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        }
      }
    });
  }

  test(`/${doc}: every link inside the site leads somewhere`, async ({ page }) => {
    test.slow(); // opens about ten pages
    await page.goto(`/en/${doc}`);
    const hrefs = await page.locator("main a").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))].filter((h) => !h.startsWith("http")));
    for (const href of hrefs) {
      const [path, id] = href.split("#");
      if (path) expect((await page.goto(path))?.status(), href).toBe(200);
      else await page.goto(`/${doc}`);
      if (id) await expect(page.locator(`#${id}`), href).toHaveCount(1);
    }
  });
}

test("the contents list jumps to a section on a phone and folds away", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/en/terms");
  await page.locator("summary").click();
  await page.getByRole("link", { name: "Moodle with submissions: please read" }).click();
  await expect(page).toHaveURL(/#moodle$/);
  await expect(page.locator("#moodle")).toBeInViewport();
  await expect(page.locator("details")).not.toHaveAttribute("open");
});

test("sign-in and sign-up both show the agreement, with links in a new tab", async ({ page }) => {
  await page.goto("/en/login");
  const line = page.getByText("By continuing, you agree to the");
  await expect(line).toBeVisible();
  for (const [name, href] of [["Terms of Service", "/terms"], ["Privacy Policy", "/privacy"]] as const) {
    const link = line.getByRole("link", { name });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  await page.getByRole("tab", { name: "Sign up" }).click();
  await expect(line).toBeVisible();
  expect(await axe(page)).toEqual([]);
});
