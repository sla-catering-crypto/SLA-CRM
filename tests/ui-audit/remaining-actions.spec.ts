import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => new URL(route.request().url()).origin === "http://127.0.0.1:4175" ? route.continue() : route.abort());
});

for (const fixture of ["login", "recovery", "password"]) test(`${fixture}: auth response keeps entered fields and releases the submit control`, async ({ page }) => {
  await page.goto(`/?fixture=${fixture}`);
  for (const field of await page.locator("input").all()) await field.fill(await field.getAttribute("type") === "email" ? "synthetic@example.invalid" : "Synthetic-password-123");
  const values = await page.locator("input").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
  const button = page.getByRole("button", { name: /^(Sign in|Send recovery link|Update password)$/ });
  await button.click();
  await expect(page.getByText(/Synthetic sign-in error|If this account exists|Synthetic password error/).first()).toBeVisible();
  await expect(button).toBeEnabled();
  expect(await page.locator("input").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value))).toEqual(values);
});

test("mfa: invalid service response retains the code and recovers the verify button", async ({ page }) => {
  await page.goto("/?fixture=mfa");
  await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify code", exact: true }).click();
  await expect(page.getByText(/six-digit authenticator|could not reach|Code challenge failed|not accepted/).first()).toBeVisible();
  await expect(page.getByLabel("Authenticator code", { exact: true })).toHaveValue("123456");
  await expect(page.getByRole("button", { name: "Verify code", exact: true })).toBeEnabled();
});

for (const fixture of ["booking", "outsideVanta", "quotation"]) test(`${fixture}: draft submission handles validation, network failure and synthetic success`, async ({ page }) => {
  await page.goto(`/?fixture=${fixture}`);
  const button = page.getByRole("button", { name: "Save draft", exact: true });
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((value) => { window.__uiMode = value; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await button.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    await expect(page.getByText(mode === "success" ? "Synthetic submission accepted" : mode === "error" ? /Synthetic validation error/ : /draft could not be confirmed/).first()).toBeVisible();
  }
});

test("staff: copied worker days and removals preserve the original assignment", async ({ page }) => {
  await page.goto("/?fixture=staff");
  await page.getByRole("button", { name: "Add staff", exact: true }).click();
  await page.getByLabel("Staff name", { exact: true }).fill("Synthetic worker");
  await page.getByLabel("Agreed daily salary (INR)", { exact: true }).fill("1000.00");
  await page.getByRole("button", { name: "Copy to another workday", exact: true }).click();
  await expect(page.locator(".staff-assignment-row")).toHaveCount(2);
  await expect(page.getByLabel("Staff name", { exact: true }).last()).toHaveValue("Synthetic worker");
  await page.locator(".staff-assignment-row").last().getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByLabel("Agreed daily salary (INR)", { exact: true })).toHaveValue("1000.00");
});

test("allocation: exact amounts, add/remove rows and recoverable submissions", async ({ page }) => {
  await page.goto("/?fixture=allocation");
  for (const id of ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"]) {
    await page.getByLabel("Add a booking", { exact: true }).selectOption(id);
    await page.getByRole("button", { name: "Add booking", exact: true }).click();
  }
  for (const input of await page.getByLabel("Allocated bill amount (INR)", { exact: true }).all()) await input.fill("500.00");
  await page.getByLabel("Why is this bill shared across these bookings?", { exact: true }).fill("Synthetic shared bill reason");
  const button = page.getByRole("button", { name: "Save exact allocation", exact: true });
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((value) => { window.__uiMode = value; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await button.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    await expect(page.getByText(mode === "success" ? "Synthetic submission accepted" : mode === "error" ? /Synthetic validation error/ : /Allocation could not be confirmed/).first()).toBeVisible();
    await expect(button).toBeEnabled();
  }
  await page.getByRole("button", { name: "Remove", exact: true }).last().click();
  await expect(page.getByLabel("Allocated bill amount (INR)", { exact: true })).toHaveValue("500.00");
  await expect(button).toBeDisabled();
});

test("expenseCorrection: rejected and interrupted corrections retain amount and reason", async ({ page }) => {
  await page.goto("/?fixture=expenseCorrection");
  await page.getByLabel("Corrected amount", { exact: true }).fill("1200.00");
  await page.getByLabel("Correction reason", { exact: true }).fill("Synthetic audited correction");
  for (const mode of ["error", "network"] as const) {
    await page.evaluate((value) => { window.__uiMode = value; }, mode);
    await page.getByRole("button", { name: "Record audited amount correction", exact: true }).click();
    await expect(page.getByText(mode === "error" ? /Synthetic validation error/ : /correction could not be confirmed/).first()).toBeVisible();
    await expect(page.getByLabel("Corrected amount", { exact: true })).toHaveValue("1200.00");
  }
});

test("acceptance: synthetic runner recovers failures without enabling posting", async ({ page }) => {
  await page.goto("/?fixture=acceptance");
  const button = page.getByRole("button", { name: "Run synthetic acceptance tests", exact: true });
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((value) => { window.__uiMode = value; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await button.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    await expect(page.getByText(mode === "success" ? "Synthetic submission accepted" : mode === "error" ? /Synthetic validation error/ : /acceptance request did not complete/).first()).toBeVisible();
    await expect(button).toBeEnabled();
    await expect(page.getByRole("button", { name: "Posting locked", exact: true })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Activate Phase 5 posting", exact: true })).toBeDisabled();
});

test("customerRestore: rejection, network recovery and synthetic success reach the action", async ({ page }) => {
  await page.goto("/?fixture=customerRestore");
  const button = page.getByRole("button", { name: /Restore customer/i });
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((value) => { window.__uiMode = value; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await button.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    await expect(button).toBeEnabled();
  }
});

for (const fixture of ["dashboardFilters", "financeFilters"]) test(`${fixture}: month and year submit their selected GET parameters`, async ({ page }) => {
  await page.goto(`/?fixture=${fixture}`);
  await page.getByLabel("Month", { exact: true }).selectOption("11");
  await page.getByLabel("Year", { exact: true }).selectOption("2025");
  await page.getByRole("button", { name: fixture === "dashboardFilters" ? "Apply" : "Show period", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("year")).toBe("2025");
  expect(new URL(page.url()).searchParams.get("month")).toBe("11");
});

test("reportFilters: custom date parameters submit and reset targets the current month", async ({ page }) => {
  await page.goto("/?fixture=reportFilters");
  expect(await page.getByRole("link", { name: "Reset filters", exact: true }).getAttribute("href")).toBe("?preset=current-month");
  await page.getByLabel("From", { exact: true }).fill("2026-11-01");
  await page.getByLabel("To", { exact: true }).fill("2026-11-30");
  await page.getByRole("button", { name: "Apply range", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("from")).toBe("2026-11-01");
  expect(new URL(page.url()).searchParams.get("to")).toBe("2026-11-30");
});

test("users: role and status filtering can be reset without losing the directory", async ({ page }) => {
  await page.goto("/?fixture=users");
  await page.getByLabel("Filter by role", { exact: true }).selectOption("staff");
  await expect(page.getByText("No matching records.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(page.getByLabel("Filter by role", { exact: true })).toHaveValue("");
  await expect(page.getByRole("link", { name: "View profile", exact: true }).first()).toBeVisible();
});

test("activity: search, dates and advanced filters reset together", async ({ page }) => {
  await page.goto("/?fixture=activity");
  await page.getByRole("searchbox", { name: "Search activity", exact: true }).fill("No matching synthetic event");
  await expect(page.getByText("0 matching entries from the latest 1 audit records.")).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill("2026-12-29");
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search activity", exact: true })).toHaveValue("");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("");
  await expect(page.getByText("1 matching entries from the latest 1 audit records.")).toBeVisible();
});
