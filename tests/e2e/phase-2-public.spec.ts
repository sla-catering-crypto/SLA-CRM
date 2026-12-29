import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("public recovery and sign-in pages expose no registration", async ({ page }) => {
  const response = await page.goto("/login");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response?.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(response?.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  const csp = response?.headers()["content-security-policy"] ?? "";
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).toContain("frame-ancestors 'self'");
  expect(nonce).toBeTruthy();
  expect(await page.locator("script[nonce]").evaluateAll((scripts, expectedNonce) => scripts.some((script) => (script as HTMLScriptElement).nonce === expectedNonce), nonce)).toBe(true);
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

test("document issuance rejects cross-origin POST requests", async ({ request }) => {
  const response = await request.post("/api/documents/issue", {
    headers: { origin: "https://attacker.example", "content-type": "application/json" },
    data: { documentType: "quotation", bookingId: "11111111-1111-4111-8111-111111111111", requestKey: "11111111-1111-4111-8111-111111111112" },
  });
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({ ok: false, message: "This request must come from the SLA CRM application." });
});

test("anonymous visitors are sent to sign in from every workspace route", async ({ page }) => {
  test.setTimeout(120_000);
  for (const route of [
    "/", "/customers", "/customers/new", "/customers/00000000-0000-4000-8000-000000000001",
    "/bookings", "/bookings/new", "/bookings/00000000-0000-4000-8000-000000000002",
    "/outside-vanta", "/finance", "/finance/allocations", "/finance/periods", "/finance/owner-transactions",
    "/settings", "/settings/recycle-bin", "/settings/system",
  ]) {
    try {
      await page.goto(route);
    } catch (error) {
      const expectedRedirectAbort = error instanceof Error && /ERR_ABORTED|NS_BINDING_ABORTED/.test(error.message);
      if (!expectedRedirectAbort || !/\/login(?:$|\?)/.test(page.url())) throw error;
    }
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
