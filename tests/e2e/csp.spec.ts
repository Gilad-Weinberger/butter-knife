import { expect, test } from "@playwright/test";

/** C2: the CSP must not block anything Next.js needs, and pages must hydrate. */
for (const path of ["/", "/login"]) {
  test(`no CSP violations on ${path}`, async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
    });
    page.on("pageerror", (e) => violations.push(`pageerror: ${e.message}`));
    await page.goto(path, { waitUntil: "networkidle" });
    expect(violations).toEqual([]);
    await expect(page.locator("html")).toHaveAttribute("data-theme", /light|dark/);
  });
}
