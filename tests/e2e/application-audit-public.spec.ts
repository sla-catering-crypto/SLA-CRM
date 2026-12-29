import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

type Route = { route: string; protected: boolean; file: string };
const routes = (JSON.parse(readFileSync("docs/ui-audit/inventory.json", "utf8")) as { routes: Route[] }).routes;
const sizes = [[320, 568], [360, 800], [375, 812], [390, 844], [412, 915], [480, 900], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]];
test.use({ storageState: { cookies: [], origins: [] } });

for (const route of routes) test(`route audit ${route.route}: public access behavior and rendered fallback`, async ({ page }) => {
  const path = route.route.replaceAll("[id]", "11111111-1111-4111-8111-111111111111").replace("[report]", "events");
  const response = await page.goto(path);
  expect(response?.status(), route.file).toBeLessThan(500);
  if (route.protected) await expect(page).toHaveURL(/\/login(?:\?|$)/);
  for (const theme of ["g10", "g100"]) {
    await page.evaluate((value) => {
      localStorage.setItem("sla-crm.theme.v1", value);
      document.documentElement.className = `cds--${value}`;
      document.documentElement.dataset.carbonTheme = value;
    }, theme);
    await expect(page.locator("html")).toHaveClass(new RegExp(`cds--${theme}`));
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route.route} ${theme} ${width}`).toBeLessThanOrEqual(width);
    }
  }
});
