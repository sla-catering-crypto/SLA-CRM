import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("public recovery and sign-in pages expose no registration", async ({ page }) => {
  const response = await page.goto("/login");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  await expect(page.getByRole("heading", { name: "SLA CRM sign in" })).toBeVisible();
  await expect(page.getByRole("link", { name: /sign up|register/i })).toHaveCount(0);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Recover your account" })).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("unknown routes show a safe not-found page", async ({ page }) => {
  const response = await page.goto("/phase-6-route-that-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to dashboard" })).toHaveAttribute("href", "/");
});

test("anonymous visitors are sent to sign in from every workspace route", async ({ page }) => {
  test.setTimeout(120_000);
  for (const route of [
    "/", "/customers", "/customers/new", "/customers/00000000-0000-4000-8000-000000000001",
    "/bookings", "/bookings/new", "/bookings/00000000-0000-4000-8000-000000000002",
    "/outside-vanta", "/finance", "/settings",
  ]) {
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
