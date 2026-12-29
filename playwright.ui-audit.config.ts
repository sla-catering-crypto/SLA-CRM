import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/ui-audit", outputDir: ".ui-audit/test-results", timeout: 120_000, workers: 1,
  reporter: [["list"], ["json", { outputFile: process.env.UI_AUDIT_REPORT ?? ".ui-audit/results.json" }]],
  use: { baseURL: "http://127.0.0.1:4175", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }, { name: "firefox", use: devices["Desktop Firefox"] }],
  webServer: { command: "node scripts/serve-ui-fixtures.mjs", url: "http://127.0.0.1:4175", reuseExistingServer: true, timeout: 30_000 },
});
