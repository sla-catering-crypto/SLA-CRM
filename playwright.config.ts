import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const ownerState = "tests/e2e/.auth/owner.json";
const hasOwnerState = existsSync(ownerState);

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: hasOwnerState ? [] : ["**/phase-1.spec.ts", "**/phase-1.10.spec.ts"],
  fullyParallel: true,
  reporter: "list",
  workers: process.env.CI ? 2 : 1,
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure", ...(hasOwnerState ? { storageState: ownerState } : {}) },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
