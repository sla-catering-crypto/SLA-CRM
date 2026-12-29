import { expect, test, type Page } from "@playwright/test";

test.setTimeout(45_000);

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => new URL(route.request().url()).origin === "http://127.0.0.1:4175" ? route.continue() : route.abort());
});

test("mobile shell has five equal destinations, a usable drawer and accessible action sheets", async ({ page }) => {
  for (const width of [320, 360, 390, 412, 480, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/?fixture=metrics&shell=1");
    const navigation = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(navigation).toBeVisible();
    const items = navigation.locator(":scope > a, :scope > button");
    await expect(items).toHaveCount(5);
    const boxes = await items.evaluateAll((elements) => elements.map((element) => { const box = element.getBoundingClientRect(); return { width: box.width, height: box.height, right: box.right }; }));
    expect(Math.max(...boxes.map((box) => box.width)) - Math.min(...boxes.map((box) => box.width))).toBeLessThanOrEqual(1);
    expect(boxes.every((box) => box.height >= 44 && box.right <= width)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const header = await page.locator(".app-header").boundingBox();
    expect(header?.height).toBe(48);
    for (const selector of [".app-header__mobile-search", ".app-header__notification", ".app-header__profile-menu"]) {
      const box = await page.locator(selector).first().boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
    const toggle = page.getByRole("button", { name: "Open navigation", exact: true });
    await toggle.click();
    const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(sidebar).toBeVisible();
    const drawer = await sidebar.boundingBox();
    expect(drawer!.width).toBeLessThanOrEqual(Math.min(width * .85, 320) + 1);
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await expect(page.locator(".app-shell__body")).not.toHaveAttribute("inert");
    await toggle.click();
    await page.mouse.click(width - 2, 400);
    await expect(page.locator(".app-shell")).not.toHaveClass(/overlay-open/);
    await navigation.getByRole("button", { name: "Create a record" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Quick actions" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(navigation.getByRole("button", { name: "Create a record" })).toBeFocused();
    await navigation.getByRole("button", { name: "More authorized destinations" }).click();
    await page.getByRole("navigation", { name: "Authorized destinations" }).getByRole("link", { name: "Outside Vanta", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".app-shell__body")).not.toHaveAttribute("inert");
  }
});

test("resize, keyboard viewport and rejected navigation preserve unsaved fields", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?fixture=customerNew&shell=1");
  await page.getByLabel("Full name", { exact: true }).fill("Synthetic unsaved customer");
  await page.evaluate(() => { Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => 440 }); window.visualViewport!.dispatchEvent(new Event("resize")); });
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeHidden();
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue("Synthetic unsaved customer");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  expect(await page.evaluate(() => window.__uiRoute)).toBeUndefined();
});

async function fillRequired(page: Page) {
  for (const input of await page.locator("form input[required], form textarea[required]").all()) {
    if (!await input.isVisible() || !await input.isEnabled()) continue;
    const type = await input.getAttribute("type");
    if (["checkbox", "radio", "hidden"].includes(type ?? "")) continue;
    const name = await input.getAttribute("name");
    const id = await input.getAttribute("id");
    await input.fill(type === "date" ? "2026-12-28" : type === "month" ? "2026-12" : type === "time" ? "12:00" : type === "email" ? "synthetic@example.invalid" : type === "number" ? /month/.test(`${id}`) ? "12" : /year/.test(`${id}`) ? "2026" : "1000" : /mobile|phone/i.test(`${id} ${name}`) ? "9999999999" : "Synthetic entered value");
  }
}

const actionForms = ["customerNew", "customerEdit", "invitationPassword", "budget", "business", "notificationPreferences", "userInvitation", "userProfile", "permissions", "periodClose", "periodReopen", "sessions", "supplier", "owner", "transfer", "reconciliation", "supplierPayment"];
for (const fixture of actionForms) test(`${fixture}: errors retain values, transport failures recover and success reaches the intended action`, async ({ page }) => {
  await page.goto(`/?fixture=${fixture}`);
  await fillRequired(page);
  const form = page.locator("form").first();
  const retained = form.locator('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([readonly])').first();
  const original = await retained.count() ? await retained.inputValue() : null;
  await form.evaluate((element) => { (element as HTMLFormElement).noValidate = true; });
  const submit = form.locator('button[type="submit"]').first();
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((next) => { window.__uiMode = next; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await submit.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    if (mode !== "success") {
      await expect(page.getByText(/Synthetic validation error|could not be confirmed/i).first()).toBeVisible();
      if (original !== null) await expect(retained).toHaveValue(original);
      await expect(submit).toBeEnabled();
    } else await expect.poll(() => page.evaluate(() => Boolean(window.__uiRoute) || Boolean(document.querySelector('.cds--inline-notification--success')))).toBe(true);
  }
});

const dialogs = [
  ["customerPayment", "Record payment", "Record payment"], ["salary", "Record salary payment", "Record payment"],
  ["cancellation", "Cancel booking", "Approve cancellation"], ["reversal", "Reverse", "Record reversal"],
  ["completion", "Complete session", "Mark complete"], ["salaryReversal", "Reverse", "Create linked reversal"],
  ["wageConfirmation", "Confirm work and incur wage", "Confirm expense"], ["wageCorrection", "Adjust agreed wage", "Save audited adjustment"],
  ["financeReversal", "Reverse movement", "Record reversal"], ["supplierStatus", "Deactivate supplier", "Save status"],
  ["customerArchive", "Archive customer", "Archive customer"], ["policy", "Review policy change", "Save policy version"],
];
for (const [fixture, trigger, submitLabel] of dialogs) test(`${fixture}: modal submit handles rejection, network failure and success`, async ({ page }) => {
  await page.goto(`/?fixture=${fixture}`);
  await page.getByRole("button", { name: trigger, exact: true }).click();
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  for (const input of await modal.locator("textarea").all()) await input.fill("Synthetic audited reason");
  const submit = modal.getByRole("button", { name: submitLabel, exact: true });
  expect(await submit.count(), `Expected primary action: ${submitLabel}`).toBe(1);
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((next) => { window.__uiMode = next; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await submit.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    if (mode !== "success") {
      await expect(modal.getByText(/Synthetic validation error|could not be confirmed/i).first()).toBeVisible();
      await expect(submit).toBeEnabled();
    }
  }
});

test("booking sessions and menus keep edited values through additions and confirmed removals", async ({ page }) => {
  await page.goto("/?fixture=booking");
  await page.getByLabel("Dish 1", { exact: true }).fill("Synthetic rice");
  await page.getByRole("button", { name: "Add meal session", exact: true }).click();
  await expect(page.locator(".booking-session")).toHaveCount(2);
  await expect(page.getByLabel("Dish 1", { exact: true }).first()).toHaveValue("Synthetic rice");
  await page.locator(".booking-session").last().getByRole("button", { name: "Remove session", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove session", exact: true }).click();
  await expect(page.locator(".booking-session")).toHaveCount(1);
  await expect(page.getByLabel("Dish 1", { exact: true })).toHaveValue("Synthetic rice");
});

test("expense dynamic rows retain both quick and detailed entries; failed save and retry are recoverable", async ({ page }) => {
  await page.goto("/?fixture=expense");
  await page.getByRole("button", { name: "Detailed items", exact: true }).click();
  await page.getByLabel("Item name", { exact: true }).fill("Synthetic rice");
  await page.getByLabel("Unit price", { exact: true }).fill("100.00");
  await page.getByRole("button", { name: "Add purchase item", exact: true }).click();
  await expect(page.locator(".finance-item-card")).toHaveCount(2);
  await page.locator(".finance-item-card").last().getByRole("button", { name: "Remove item" }).click();
  await page.getByRole("button", { name: "Quick expense", exact: true }).click();
  await page.getByLabel("Amount", { exact: true }).fill("100.00");
  await page.getByRole("button", { name: "Detailed items", exact: true }).click();
  await expect(page.getByLabel("Item name", { exact: true })).toHaveValue("Synthetic rice");
  await page.getByLabel("Reason bill is unavailable").fill("Synthetic test has no private bill");
  await page.locator("form").evaluate((form) => { (form as HTMLFormElement).noValidate = true; });
  await page.evaluate(() => { window.__uiMode = "network"; });
  await page.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(page.getByText(/expense could not be confirmed/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save expense", exact: true })).toBeEnabled();
  await expect(page.getByLabel("Item name", { exact: true })).toHaveValue("Synthetic rice");
});

test("responsive user cards expose role, status, profile and secondary details", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?fixture=users");
  const cards = page.getByRole("region", { name: "Managed profiles cards" });
  await expect(cards).toBeVisible();
  await expect(cards.getByText("Super Admin", { exact: true })).toBeVisible();
  await expect(cards.getByRole("link", { name: "View profile" }).first()).toBeVisible();
  await expect(cards.getByRole("link", { name: "More actions" }).first()).toBeVisible();
  await cards.getByText("Profile details", { exact: true }).first().click();
  await expect(cards.getByText("Profile ID", { exact: true }).first()).toBeVisible();
});

for (const kind of ["Cash", "Bank", "UPI"]) test(`${kind} account editor: responsive modal and recoverable submissions`, async ({ page }) => {
  await page.goto("/?fixture=paymentAccounts");
  await page.getByRole("tab", { name: `${kind} Accounts`, exact: true }).click();
  await page.getByRole("button", { name: `Add ${kind} Account`, exact: true }).click();
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  for (const theme of ["g10", "g100"]) for (const width of [320, 360, 375, 390, 412, 480, 768, 1024, 1366, 1920]) {
    await page.evaluate((value) => { document.documentElement.className = `cds--${value}`; }, theme);
    await page.setViewportSize({ width, height: 800 });
    const box = await modal.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(801);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const input = modal.locator('input:not([readonly]):not([type=checkbox]):not([type=hidden])').first();
  await input.fill("Synthetic account name");
  const submit = modal.getByRole("button", { name: kind === "UPI" ? "Save UPI account" : "Save account", exact: true });
  for (const mode of ["error", "network", "success"] as const) {
    await page.evaluate((next) => { window.__uiMode = next; }, mode);
    const previous = await page.evaluate(() => window.__uiCalls.length);
    await submit.click();
    await expect.poll(() => page.evaluate(() => window.__uiCalls.length)).toBeGreaterThan(previous);
    if (mode === "success") await expect(modal).toHaveCount(0);
    else { await expect(submit).toBeEnabled(); await expect(input).toHaveValue("Synthetic account name"); await expect(modal.getByText(/Synthetic validation error|could not be saved/i).first()).toBeVisible(); }
  }
});

test("bill upload preserves the selection on server/network failure and supports removal", async ({ page }) => {
  await page.goto("/?fixture=bills");
  let mode = "error";
  await page.route("**/api/expense-bills", (route) => mode === "network" ? route.abort() : route.fulfill({ status: 422, json: { ok: false, message: "Synthetic upload rejection" } }));
  await page.getByLabel("Add bill files", { exact: true }).setInputFiles({ name: "synthetic-bill.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nSynthetic test only") });
  await page.getByRole("button", { name: "Upload bills", exact: true }).click();
  await expect(page.getByText(/Synthetic upload rejection/)).toBeVisible();
  mode = "network";
  await page.getByRole("button", { name: "Upload bills", exact: true }).click();
  await expect(page.getByText(/upload could not finish/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload bills", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remove", exact: true })).toHaveCount(0);
});

test("document generation shows HTTP and network errors without losing its retry control", async ({ page }) => {
  await page.goto("/?fixture=document");
  let mode = "error";
  await page.route("**/api/documents/issue", (route) => mode === "network" ? route.abort() : route.fulfill({ status: 409, json: { message: "Synthetic document rejection" } }));
  const button = page.getByRole("button").filter({ hasText: /quotation/i }).first();
  await button.click(); await expect(page.getByText("Synthetic document rejection")).toBeVisible();
  mode = "network";
  await button.click(); await expect(page.getByText(/Network error/)).toBeVisible(); await expect(button).toBeEnabled();
});

test("record action menu keeps its reason on failure and completes a scoped Recycle Bin move", async ({ page }) => {
  const fragmentPropErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Invalid prop `closeMenu` supplied to `React.Fragment`")) fragmentPropErrors.push(message.text());
  });
  await page.goto("/?fixture=recordActions");
  await page.getByRole("button", { name: "Actions for customer" }).click();
  expect(fragmentPropErrors).toEqual([]);
  await page.getByRole("menuitem", { name: /Move to Recycle Bin/ }).click();
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  const reason = modal.getByLabel("Reason");
  await reason.fill("Synthetic duplicate customer record");
  const submit = modal.getByRole("button", { name: "Move to Recycle Bin", exact: true });
  for (const mode of ["error", "network"] as const) {
    await page.evaluate((next) => { window.__uiMode = next; }, mode);
    await submit.click();
    await expect(submit).toBeEnabled();
    await expect(reason).toHaveValue("Synthetic duplicate customer record");
  }
  await page.evaluate(() => { window.__uiMode = "success"; });
  await submit.click();
  await expect(modal).toHaveCount(0);
});
