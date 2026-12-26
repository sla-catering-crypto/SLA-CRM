import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const screenshotDirectory = resolve(process.cwd(), "artifacts/phase-1");

test("dashboard shell, synthetic data and active navigation render", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText(/All figures and records on this screen are synthetic demonstration data/)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Monthly revenue", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today’s catering events" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Calendar" })).toHaveCount(0);
});

test("theme switcher persists and system preference follows the device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveClass(/cds--g100/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/cds--g100/);

  await page.goto("/settings");
  await page.locator("label[for='theme-system']").click();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/cds--g100/);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveClass(/cds--g10/);
});

test("mobile navigation opens accessibly and closes on Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menuButton = page.getByRole("button", { name: "Open navigation" });
  await menuButton.click();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Dashboard" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeFocused();
});

test("booking prototype manages sessions and menu rows with confirmation", async ({ page }) => {
  await page.goto("/bookings/new");
  await expect(page.getByRole("heading", { name: "New catering booking" })).toBeVisible();
  await page.getByRole("button", { name: "Add meal session" }).click();
  await expect(page.getByRole("button", { name: "2. Meal session 2" })).toBeVisible();
  await page.getByRole("button", { name: "Add menu item" }).first().click();
  await expect(page.getByRole("textbox", { name: "Menu item 2" })).toBeVisible();
  const secondSession = page.locator(".booking-session").nth(1);
  await secondSession.getByRole("button", { name: "Remove session" }).click();
  const modal = page.getByRole("dialog", { name: "Please confirm" });
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("heading", { name: "Remove this meal session?" })).toBeVisible();
  await modal.getByRole("button", { name: "Remove session" }).click();
  await expect(page.locator(".booking-session")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "2. Meal session 2" })).toHaveCount(0);
});

test("prototype validation is accessible and does not save a booking", async ({ page }) => {
  await page.goto("/bookings/new");
  await page.getByRole("button", { name: "Validate prototype (no save)" }).click();
  await expect(page.getByText("Enter the customer name.")).toBeVisible();
  await expect(page.getByText("Enter a reachable mobile number.")).toBeVisible();
  await expect(page.getByText("Enter the default venue.")).toBeVisible();
  await expect(page.getByText("No customer record, quote or financial posting is created.")).toBeVisible();
});

test("safe draft restores allowlisted fields and excludes sensitive booking data", async ({ page }) => {
  await page.goto("/bookings/new");
  await page.locator("label[for='draft-opt-in']").click();
  await page.getByLabel("Customer name").fill("Sensitive Customer Name");
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByLabel("Default venue").fill("Sensitive Venue Name");
  await page.getByLabel("Notes").fill("Sensitive private note");
  await page.getByRole("textbox", { name: "Menu item 1" }).fill("Sensitive menu text");
  await page.getByLabel("Agreed plate rate (INR)").fill("456.78");
  await page.getByLabel("Service date").fill("2026-12-29");
  await page.getByLabel("Expected plates").fill("175");
  await expect(page.getByText("Safe draft saved on this device")).toBeVisible();

  const stored = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sla-crm-safe-drafts", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise<unknown>((resolve, reject) => {
      const request = database.transaction("booking-drafts", "readonly").objectStore("booking-drafts").get("sla-crm-phase1-synthetic-user");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return record;
  });
  const storedText = JSON.stringify(stored);
  expect(storedText).not.toContain("Sensitive Customer Name");
  expect(storedText).not.toContain("9876543210");
  expect(storedText).not.toContain("Sensitive Venue Name");
  expect(storedText).not.toContain("Sensitive private note");
  expect(storedText).not.toContain("Sensitive menu text");
  expect(storedText).not.toContain("456.78");
  expect(storedText).toContain("2026-12-29");

  await page.reload();
  await expect(page.getByRole("region", { name: "Draft recovery" })).toBeVisible();
  mkdirSync(screenshotDirectory, { recursive: true });
  await page.screenshot({ path: resolve(screenshotDirectory, "draft-recovery-notification.png"), fullPage: true, caret: "initial" });
  await page.getByRole("button", { name: "Restore session details" }).click();
  await expect(page.getByLabel("Service date")).toHaveValue("2026-12-29");
  await expect(page.getByLabel("Expected plates")).toHaveValue("175");
  await expect(page.getByLabel("Customer name")).toHaveValue("");
  await expect(page.getByLabel("Mobile number")).toHaveValue("");
  await expect(page.getByLabel("Default venue")).toHaveValue("");
  await expect(page.getByLabel("Notes")).toHaveValue("");
});

test("draft storage denial is announced without breaking the form", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", {
      configurable: true,
      get() { throw new DOMException("Storage blocked", "SecurityError"); },
    });
  });
  await page.goto("/bookings/new");
  await page.locator("label[for='draft-opt-in']").click();
  await expect(page.getByText("Browser storage is unavailable")).toBeVisible();
  await expect(page.getByRole("heading", { name: "New catering booking" })).toBeVisible();
});

test("all requested viewport widths stay within the viewport in both themes", async ({ page }) => {
  for (const width of [360, 390, 768, 1024, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => window.localStorage.setItem("sla-crm.theme.v1", "g10"));
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/cds--g10/);
    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    expect(widths.document, `light document overflow at ${width}px: ${JSON.stringify(widths)}`).toBeLessThanOrEqual(widths.viewport);
    expect(widths.body, `light body overflow at ${width}px: ${JSON.stringify(widths)}`).toBeLessThanOrEqual(widths.viewport);
    await page.getByRole("button", { name: /Switch to (dark|light) theme/ }).click();
    await expect(page.locator("html")).toHaveClass(/cds--g100/);
    const darkWidths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(darkWidths.document, `dark document overflow at ${width}px`).toBeLessThanOrEqual(darkWidths.viewport);
    expect(darkWidths.body, `dark body overflow at ${width}px`).toBeLessThanOrEqual(darkWidths.viewport);
  }
});

test("captures the requested dashboard and booking screenshots", async ({ page }) => {
  mkdirSync(screenshotDirectory, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.screenshot({ path: resolve(screenshotDirectory, "dashboard-desktop-light.png"), fullPage: true, caret: "initial" });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.screenshot({ path: resolve(screenshotDirectory, "dashboard-desktop-dark.png"), fullPage: true, caret: "initial" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await page.screenshot({ path: resolve(screenshotDirectory, "dashboard-mobile-light.png"), fullPage: true, caret: "initial" });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.screenshot({ path: resolve(screenshotDirectory, "dashboard-mobile-dark.png"), fullPage: true, caret: "initial" });

  await page.setViewportSize({ width: 1366, height: 1100 });
  await page.goto("/bookings/new");
  await page.screenshot({ path: resolve(screenshotDirectory, "booking-form.png"), fullPage: true, caret: "initial" });
  await page.getByRole("button", { name: "Add meal session" }).click();
  await page.screenshot({ path: resolve(screenshotDirectory, "multi-session-booking-form.png"), fullPage: true, caret: "initial" });
});
