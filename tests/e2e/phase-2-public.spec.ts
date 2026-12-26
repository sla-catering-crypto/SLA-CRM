import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("public recovery and sign-in pages expose no registration", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "SLA CRM sign in" })).toBeVisible();
  await expect(page.getByRole("link", { name: /sign up|register/i })).toHaveCount(0);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Recover your account" })).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("anonymous visitors are sent to sign in from every workspace route", async ({ page }) => {
  test.setTimeout(120_000);
  for (const route of ["/", "/customers", "/bookings/new", "/outside-vanta", "/finance", "/settings"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "SLA CRM sign in" })).toBeVisible();
  }
  const mfa = await page.request.get("/mfa", { maxRedirects: 0 });
  expect(mfa.status()).toBe(307);
  expect(mfa.headers().location).toBe("/login");
});

test("sign-in and recovery remain usable across target widths and both themes", async ({ page }) => {
  test.setTimeout(90_000);
  for (const route of ["/login", "/forgot-password"]) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    for (const theme of ["g10", "g100"]) {
      await page.evaluate((value) => localStorage.setItem("sla-crm.theme.v1", value), theme);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(new RegExp(`cds--${theme}`));
      for (const width of [360, 390, 768, 1366, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.getByLabel("Email address")).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        expect(overflow).toBe(false);
      }
    }
  }
});
