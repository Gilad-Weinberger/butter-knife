import { expect, test } from "@playwright/test";

/**
 * Auth flows against the real Supabase project (dev data, tagged @dev.cfpp.local,
 * removed by supabase/scripts/cleanup-dev-data.sql). Needs `next dev` with
 * ALLOW_DEV_LOGIN=1 and the S10 dev users.
 */
test("dev login → app shell with profile and semesters", async ({ page }) => {
  await page.goto("/api/auth/dev-login?as=noa");
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Noa (dev)")).toBeVisible();
  await expect(page.locator("select")).toBeVisible();
});

// Creates a real (tagged) account in Supabase on every run, so it is opt-in.
test("email sign-up → onboarding → app, then sign out and sign in again", async ({ page }) => {
  test.skip(process.env.E2E_ALLOW_SIGNUP !== "1", "set E2E_ALLOW_SIGNUP=1 to run (creates a dev account)");
  const email = `e2e-${Date.now()}@dev.cfpp.local`;
  const password = `pw-${Math.random().toString(36).slice(2)}-Aa1`;
  await page.goto("/login");
  await page.getByRole("tab").nth(1).click();
  await page.locator('input[name="displayName"]').fill("E2E (dev)");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/app\/onboarding\/language$/);

  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("E2E (dev)")).toBeVisible();

  await page.getByText("E2E (dev)").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("wrong-password");
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole("alert")).toContainText(/wrong email or password/i);

  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/app$/);
});
