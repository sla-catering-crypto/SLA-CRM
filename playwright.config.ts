import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const ownerState = "tests/e2e/.auth/owner.json";
const hasIsolatedOwnerState = process.env.SLA_E2E_ISOLATED === "1" && existsSync(ownerState);

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: hasIsolatedOwnerState ? [] : ["**/phase-1.spec.ts", "**/phase-1.10.spec.ts"],
  fullyParallel: true,
  reporter: [["list"], ["json", { outputFile: process.env.E2E_AUDIT_REPORT ?? ".ui-audit/e2e-results.json" }]],
  workers: process.env.CI ? 2 : 1,
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure", ...(hasIsolatedOwnerState ? { storageState: ownerState } : {}) },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: {
    command: "node ./node_modules/next/dist/bin/next dev --turbo",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
