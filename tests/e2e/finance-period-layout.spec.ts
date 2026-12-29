import { readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "sass";
import { expect, test } from "@playwright/test";
import { FinancePeriodFilter } from "../../src/features/finance/finance-period-filter";

// Render the real component and shipped styles in isolation. No owner state,
// private records, auth bypass, or application/database requests are used.
const carbonCss = readFileSync("node_modules/@carbon/styles/css/styles.css", "utf8");
const globalCss = compile("src/app/globals.scss").css;
const appCss = compile("src/styles/app.scss", {
  loadPaths: [resolve("node_modules"), dirname(dirname(realpathSync("node_modules/@carbon/styles")))],
}).css;
const markup = renderToStaticMarkup(createElement(FinancePeriodFilter, {
  label: "December 2026", year: 2026, month: 12, action: "/finance",
  previousMonth: { month: 11, year: 2026 }, nextMonth: { month: 1, year: 2027 },
}));

test("finance period fields, labels and month navigation align in both themes", async ({ page }, testInfo) => {
  for (const theme of ["g10", "g100"]) {
    for (const width of [360, 390, 768, 1366, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(`<html class="cds--${theme}"><head><style>${carbonCss}\n${globalCss}\n${appCss}
        body { margin: 0; padding: 16px; background: var(--cds-background); color: var(--cds-text-primary); }
      </style></head><body><main class="finance-page">${markup}</main></body></html>`);
      await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
      const geometry = await page.evaluate(() => {
        const controls = ["finance-month", "finance-year", "finance-from", "finance-to"].map((id) => {
          const input = document.getElementById(id)!;
          const label = document.querySelector(`label[for="${id}"]`)!;
          const box = input.getBoundingClientRect(); const labelBox = label.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, labelLeft: labelBox.left, labelBottom: labelBox.bottom, width: box.width };
        });
        const links = [...document.querySelectorAll("nav a")].map((link) => link.getBoundingClientRect());
        return {
          controls, documentWidth: document.documentElement.scrollWidth,
          linkGap: links[1].left - links[0].right,
          spacing: getComputedStyle(document.documentElement).getPropertyValue("--cds-spacing-05").trim(),
        };
      });
      expect(geometry.spacing).toBe("1rem");
      expect(geometry.documentWidth).toBeLessThanOrEqual(width);
      // Firefox reports fractional CSS pixels for the 12px Carbon spacing token.
      expect(geometry.linkGap).toBeGreaterThanOrEqual(11.9);
      for (const control of geometry.controls) {
        expect(control.width).toBeGreaterThan(120);
        expect(control.left).toBeGreaterThanOrEqual(0);
        expect(control.right).toBeLessThanOrEqual(width);
        expect(control.labelBottom).toBeLessThanOrEqual(control.top);
        expect(Math.abs(control.labelLeft - control.left)).toBeLessThanOrEqual(1);
      }
      if (width === 390 || width === 1366) await page.screenshot({ path: testInfo.outputPath(`finance-period-${theme}-${width}.png`) });
    }
  }
});

test("finance period GET submission and year-boundary month links remain usable", async ({ page }) => {
  await page.route("http://finance-layout.test/**", (route) => route.fulfill({ contentType: "text/html", body: `<html><body>${markup}</body></html>` }));
  await page.goto("http://finance-layout.test/finance");
  await expect(page.getByRole("link", { name: "Previous month" })).toHaveAttribute("href", "/finance?month=11&year=2026");
  await expect(page.getByRole("link", { name: "Next month" })).toHaveAttribute("href", "/finance?month=1&year=2027");
  await page.getByLabel("Custom from").fill("2026-12-01");
  await page.getByLabel("Custom to").fill("2026-12-28");
  await page.getByRole("button", { name: "Show period" }).click();
  await expect(page).toHaveURL("http://finance-layout.test/finance?month=12&year=2026&from=2026-12-01&to=2026-12-28");
});
