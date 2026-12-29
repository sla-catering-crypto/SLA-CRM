import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const baseUrl = process.env.SLA_E2E_BASE_URL ?? "http://localhost:3000";
const statePath = "tests/e2e/.auth/owner.json";
const browser = await chromium.launch({ headless: false });
const context = await browser.newContext();
const page = await context.newPage();

try {
  await page.goto(new URL("/login", baseUrl));
  console.info("Sign in as the active Super Admin and finish MFA in the browser window. No credentials are read by this script.");
  await page.waitForURL((url) => !/^\/(login|mfa|forgot-password|reset-password|auth\/)/.test(url.pathname), { timeout: 0 });
  await page.goto(new URL("/outside-vanta/staff-payments", baseUrl));
  await page.getByRole("heading", { name: "Staff Payments", exact: true }).waitFor({ state: "visible", timeout: 30_000 });
  await mkdir("tests/e2e/.auth", { recursive: true });
  await writeFile(statePath, JSON.stringify(await context.storageState(), null, 2), { mode: 0o600 });
  console.info(`Saved the local authenticated test state to ignored ${statePath}. Do not commit or share this file.`);
} finally {
  await context.close();
  await browser.close();
}
