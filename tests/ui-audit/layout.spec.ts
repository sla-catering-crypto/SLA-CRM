import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

export const fixtures = ["login", "recovery", "password", "invitationPassword", "mfa", "customerNew", "customerEdit", "booking", "outsideVanta", "quotation", "staff", "customerPayment", "salary", "cancellation", "reversal", "completion", "expense", "expenseCorrection", "bills", "supplier", "supplierPayment", "owner", "transfer", "reconciliation", "allocation", "financeFilters", "budget", "business", "policy", "paymentAccounts", "notificationPreferences", "userInvitation", "userProfile", "permissions", "staffLinks", "users", "activity", "document", "whatsapp", "table", "metrics"];
const sizes = [[320, 568], [360, 800], [375, 812], [390, 844], [412, 915], [480, 900], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]];
fixtures.push("dashboardFilters", "salaryReversal", "wageConfirmation", "wageCorrection", "periodClose", "periodReopen", "financeReversal", "supplierStatus", "customerArchive", "customerRestore", "calendar", "vantaDirectory", "documentLibrary", "acceptance", "devices", "sessions", "invitationActions", "install", "theme");
fixtures.push("reportFilters");
fixtures.push("budgetHistory");
fixtures.push("ownerProfile");
fixtures.push("recordActions");
const dialogTrigger: Record<string, string> = { customerPayment: "Record payment", salary: "Record salary payment", cancellation: "Cancel booking", reversal: "Reverse", completion: "Complete session", whatsapp: "WhatsApp customer", salaryReversal: "Reverse", wageConfirmation: "Confirm work and incur wage", wageCorrection: "Adjust agreed wage", financeReversal: "Reverse movement", supplierStatus: "Deactivate supplier", customerArchive: "Archive customer" };

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => new URL(route.request().url()).origin === "http://127.0.0.1:4175" ? route.continue() : route.abort());
});

for (const fixture of fixtures) test(`${fixture}: responsive labels, controls and data across all sizes and themes`, async ({ page }, testInfo) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  const shell = !["login", "recovery", "password", "invitationPassword", "mfa"].includes(fixture);
  testInfo.annotations.push({ type: "render-scope", description: shell ? "Real components inside the synthetic AppShell" : "Public component in isolation" });
  await page.goto(`/?fixture=${fixture}${shell ? "&shell=1" : ""}`);
  expect(runtimeErrors, "Fixture initialization errors").toEqual([]);
  await expect(page.locator("#root")).not.toBeEmpty();
  if (dialogTrigger[fixture]) {
    const trigger = page.getByRole("button", { name: dialogTrigger[fixture], exact: true });
    await trigger.click(); await expect(page.getByRole("dialog")).toBeVisible();
  }
  if (fixture === "recordActions") {
    await page.getByRole("button", { name: "Actions for customer" }).click();
    await page.getByRole("menuitem", { name: /Move to Recycle Bin/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  }
  if (fixture === "staff") await page.getByRole("button", { name: "Add staff", exact: true }).click();
  const violations: string[] = [];
  for (const theme of ["g10", "g100"]) {
    await page.evaluate((value) => { document.documentElement.className = `cds--${value}`; document.documentElement.dataset.carbonTheme = value; }, theme);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const toggle of await page.locator('.filter-panel .cds--accordion__heading[aria-expanded="false"]').all()) await toggle.click();
      await page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        await Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined)));
        window.scrollTo(0, 0);
      });
      const result = await page.evaluate(() => {
        const visible = (element: Element) => { const box = element.getBoundingClientRect(); const style = getComputedStyle(element); return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.opacity !== "0" && style.clipPath === "none" && style.clip === "auto"; };
        const inputs = [...document.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea")].filter(visible);
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          clipped: inputs.filter((element) => { const box = element.getBoundingClientRect(); return box.left < -1 || box.right > window.innerWidth + 1; }).map((element) => element.id),
          unlabeled: inputs.filter((element) => !element.labels?.length && !element.getAttribute("aria-label") && !element.getAttribute("aria-labelledby")).map((element) => element.id),
          dialogs: [...document.querySelectorAll('[role="dialog"]')].filter(visible).filter((element) => { const box = element.getBoundingClientRect(); return box.left < -1 || box.right > window.innerWidth + 1 || box.bottom > window.innerHeight + 1; }).length,
          clippedStatus: [...document.querySelectorAll(".booking-financial-summary__heading .cds--tag__label")].filter(visible).filter((element) => element.scrollWidth > element.clientWidth + 1).length,
        };
      });
      if (result.overflow > 1 || result.clipped.length || result.unlabeled.length || result.dialogs || result.clippedStatus) violations.push(`${theme} ${width}x${height}: ${JSON.stringify(result)}`);
      if (testInfo.project.name === "chromium" && [390, 768, 1366].includes(width)) {
        const stage = process.env.UI_AUDIT_STAGE ?? "after";
        mkdirSync(`.ui-audit/screenshots/${stage}`, { recursive: true });
        await page.screenshot({ path: `.ui-audit/screenshots/${stage}/${fixture}-${theme}-${width}.png`, fullPage: true });
      }
    }
  }
  expect(runtimeErrors, `Runtime errors for ${fixture}`).toEqual([]);
  expect(violations, `Responsive issues for ${fixture}`).toEqual([]);
});
