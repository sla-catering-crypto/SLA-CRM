import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

const ownerState = "tests/e2e/.auth/owner.json";
const hasOwnerState = process.env.SLA_E2E_ISOLATED === "1" && existsSync(ownerState);

test.skip(!hasOwnerState, "Phase 12 workspace checks require a local MFA-complete isolated owner state in the ignored tests/e2e/.auth directory.");
test.use({ storageState: hasOwnerState ? ownerState : { cookies: [], origins: [] } });

test("owner navigation, Create, route search and mobile More work without hydration errors", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Hydration failed|Encountered a script tag/.test(message.text())) hydrationErrors.push(message.text());
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(sidebar.locator(".cds--side-nav__items > .cds--side-nav__item")).toHaveCount(8);

  await page.getByRole("button", { name: "Create a record" }).click();
  await expect(page.getByRole("menuitem", { name: "New booking" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("searchbox", { name: "Search pages" }).fill("cash flow");
  await expect(page.getByRole("link", { name: "Cash flow" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileNavigation = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(mobileNavigation.getByRole("link", { name: "Home" })).toBeVisible();
  await mobileNavigation.getByRole("button", { name: "More authorized destinations" }).click();
  await expect(page.getByRole("navigation", { name: "Authorized destinations" }).getByRole("link", { name: "Outside Vanta", exact: true })).toBeVisible();
  expect(hydrationErrors).toEqual([]);
});

test("shared staff layout stays within the viewport across themes and target sizes", async ({ page }, testInfo) => {
  const sizes = [
    { width: 320, height: 480 },
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ];

  await page.goto("/");
  for (const theme of ["g10", "g100"] as const) {
    await page.evaluate((value) => window.localStorage.setItem("sla-crm.theme.v1", value), theme);
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.goto("/outside-vanta/staff-payments");
      await expect(page.getByRole("heading", { name: "Staff Payments", level: 1 })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Staff sections" })).toBeVisible();

      const layout = await page.evaluate(() => {
        const header = document.querySelector(".app-header");
        const headerMenu = document.querySelector(".app-header .cds--header__menu-toggle");
        const notification = document.querySelector(".app-header__notification");
        const profile = document.querySelector(".app-header__profile-menu .cds--menu-button__trigger");
        const main = document.querySelector("#main-content");
        const nav = document.querySelector(".workspace-module-nav");
        const breadcrumb = document.querySelector(".page-header .cds--breadcrumb");
        const title = document.querySelector(".page-header h1");
        const tiles = [...document.querySelectorAll(".outside-vanta-page .summary-tile")];
        const rect = (element: Element | null) => {
          if (!element) return null;
          const box = element.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
        };
        return {
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
          header: rect(header), menu: rect(headerMenu), notification: rect(notification), profile: rect(profile),
          main: rect(main), moduleNav: rect(nav), breadcrumb: rect(breadcrumb), title: rect(title),
          tileBoxes: tiles.map(rect),
          tileRows: new Set(tiles.map((tile) => Math.round(tile.getBoundingClientRect().top))).size,
          tileValuesFit: tiles.every((tile) => {
            const value = tile.querySelector(".summary-tile__value");
            return !value || value.scrollWidth <= value.clientWidth + 2;
          }),
          theme: document.documentElement.dataset.carbonTheme,
        };
      });

      expect(layout.documentWidth, `horizontal overflow at ${size.width}px in ${theme}`).toBeLessThanOrEqual(layout.viewportWidth);
      expect(layout.header?.height).toBeLessThanOrEqual(52);
      expect(layout.moduleNav?.top).toBeGreaterThanOrEqual((layout.header?.bottom ?? 0) - 1);
      expect(layout.breadcrumb?.bottom).toBeLessThanOrEqual((layout.title?.top ?? 0) + 1);
      expect(layout.tileValuesFit).toBe(true);
      expect(layout.theme).toBe(theme);
      expect(layout.tileRows).toBe(size.width > 1055 ? 1 : size.width < 672 ? 3 : 2);
      for (const control of [layout.menu, layout.notification, layout.profile]) {
        if (control) expect(Math.abs((control.top + control.height / 2) - ((layout.header?.top ?? 0) + (layout.header?.height ?? 0) / 2))).toBeLessThanOrEqual(8);
      }
      if (size.width > 1055) {
        const sidebar = await page.locator(".app-sidebar").boundingBox();
        expect(sidebar?.width).toBeGreaterThanOrEqual(47);
        expect(layout.main?.left).toBeGreaterThanOrEqual((sidebar ? sidebar.x + sidebar.width : 0) - 1);
        if (size.width === 1366) await page.screenshot({ path: testInfo.outputPath(`staff-layout-${theme}-1366.png`), fullPage: true });
      } else {
        await expect(page.locator(".app-sidebar")).toHaveCSS("visibility", "hidden");
        if (size.width === 390) await page.screenshot({ path: testInfo.outputPath(`staff-layout-${theme}-390.png`), fullPage: true });
      }
    }
  }

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/outside-vanta/staff-payments");
  const toggle = page.getByRole("button", { name: "Close navigation" });
  await toggle.click();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
  const collapsedSidebar = await page.locator(".app-sidebar").boundingBox();
  expect(collapsedSidebar?.width).toBeLessThanOrEqual(50);
  await expect(page.getByRole("heading", { name: "Staff Payments", level: 1 })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/outside-vanta/staff-payments");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.locator(".app-sidebar")).toHaveCSS("visibility", "visible");
  await page.getByRole("button", { name: "Close navigation" }).click();
  await expect(page.locator(".app-sidebar")).toHaveCSS("visibility", "hidden");
});

test("expense form fields and posting notice stay aligned at compact and wide widths", async ({ page }, testInfo) => {
  const sizes = [
    { width: 320, height: 480 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1366, height: 768 },
  ];
  await page.goto("/");
  for (const theme of ["g10", "g100"] as const) {
    await page.evaluate((value) => window.localStorage.setItem("sla-crm.theme.v1", value), theme);
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.goto("/finance/expenses/new");
      await expect(page.getByRole("heading", { name: "Add expense", level: 1 })).toBeVisible();
      const createSupplier = page.getByRole("button", { name: "Create supplier profile from these details" });
      await expect(createSupplier).toBeVisible();
      const geometry = await page.evaluate(() => {
        const form = document.querySelector(".finance-form");
        const grid = document.querySelector(".finance-form-grid");
        const createButton = document.querySelector(".finance-supplier-profile-action");
        const notice = document.querySelector(".finance-page .cds--inline-notification");
        const description = document.querySelector(".page-header__description");
        const top = (element: Element | null) => element?.getBoundingClientRect().top ?? 0;
        const box = (element: Element | null) => element?.getBoundingClientRect();
        const gridStyle = grid ? getComputedStyle(grid) : null;
        const columns = gridStyle?.gridTemplateColumns.split(" ").filter(Boolean).length ?? 0;
        const gridBox = box(grid);
        const buttonBox = box(createButton);
        const noticeBox = box(notice);
        const formBox = box(form);
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          columns,
          buttonSpansColumns: createButton ? getComputedStyle(createButton).gridColumn === "1 / -1" : false,
          buttonWithinGrid: Boolean(gridBox && buttonBox && buttonBox.left >= gridBox.left - 1 && buttonBox.right <= gridBox.right + 1),
          noticeWithinFormWidth: Boolean(noticeBox && formBox && noticeBox.width <= formBox.width + 1),
          descriptionBottom: description?.getBoundingClientRect().bottom ?? 0,
          noticeTop: top(notice),
        };
      });
      expect(geometry.overflow, `horizontal overflow at ${size.width}px in ${theme}`).toBe(false);
      expect(geometry.columns).toBe(size.width < 672 ? 1 : 2);
      expect(geometry.buttonSpansColumns).toBe(true);
      expect(geometry.buttonWithinGrid).toBe(true);
      expect(geometry.noticeWithinFormWidth).toBe(true);
      expect(geometry.descriptionBottom).toBeLessThanOrEqual(geometry.noticeTop + 1);
      if (size.width === 390 || size.width === 1366) {
        await page.screenshot({ path: testInfo.outputPath(`expense-form-${theme}-${size.width}.png`), fullPage: true });
      }
    }
  }
});
