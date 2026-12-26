import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, expect, test, type Page } from "@playwright/test";

const screenshots = resolve(process.cwd(), "docs/screenshots/phase-1.10");
const sizes = [
  [320, 480], [360, 800], [375, 812], [390, 844], [412, 915],
  [480, 900], [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080],
] as const;
const routes = ["/", "/bookings/new", "/customers", "/outside-vanta", "/finance", "/settings"];

async function ready(page: Page, route: string) {
  await page.goto(route);
  await expect(page.locator("main h1")).toBeVisible();
  if (route === "/bookings/new") await expect(page.getByLabel("Customer name")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function assertLayout(page: Page, width: number, route: string) {
  const result = await page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width };
    };
    const cards = [...document.querySelectorAll(".summary-tile")].map((element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    });
    const clippedInputs = [...document.querySelectorAll("main input, main select, main textarea, main button")]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > document.documentElement.clientWidth + 1);
      }).map((element) => element.outerHTML.slice(0, 100));
    return {
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      header: box(".app-header"),
      main: box("main"),
      heading: box("main h1"),
      nav: box(".app-sidebar"),
      cards,
      clippedInputs,
      columns: document.querySelector(".summary-grid") ? getComputedStyle(document.querySelector(".summary-grid")!).gridTemplateColumns.split(" ").length : 0,
    };
  });
  const context = `${route} at ${width}px: ${JSON.stringify(result)}`;
  expect(result.document, context).toBeLessThanOrEqual(result.viewport);
  expect(result.body, context).toBeLessThanOrEqual(result.viewport);
  expect(result.header?.bottom, context).toBe(48);
  expect(result.main?.top, context).toBeGreaterThanOrEqual(48);
  expect(result.heading?.left, context).toBeGreaterThanOrEqual(0);
  expect(result.heading?.right, context).toBeLessThanOrEqual(result.viewport);
  expect(result.clippedInputs, context).toEqual([]);
  if (width >= 1056) {
    expect(result.main?.left, context).toBeGreaterThanOrEqual(48);
    expect(result.nav?.right, context).toBeLessThanOrEqual(result.main!.left);
  } else {
    expect(result.main?.left, context).toBe(0);
    expect(result.nav?.right, context).toBeLessThanOrEqual(0);
  }
  if (route === "/") {
    expect(result.cards, context).toHaveLength(6);
    for (const card of result.cards) {
      expect(card.left, context).toBeGreaterThanOrEqual(0);
      expect(card.right, context).toBeLessThanOrEqual(result.viewport);
    }
    for (let index = 0; index < result.cards.length; index++) {
      for (let next = index + 1; next < result.cards.length; next++) {
        const a = result.cards[index];
        const b = result.cards[next];
        expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, context).toBe(true);
      }
    }
    if (width < 480) expect(result.columns, context).toBe(1);
    if (width >= 672 && width < 1056) expect(result.columns, context).toBe(2);
    if (width >= 1312) expect(result.columns, context).toBe(3);
  }
}

for (const [width, height] of sizes) {
  for (const route of routes) {
    test(`${route} reflows at ${width}×${height} in both themes`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("sla-crm.theme.v1", "g10"));
      await page.setViewportSize({ width, height });
      await ready(page, route);
      await assertLayout(page, width, route);
      await page.getByRole("button", { name: "Switch to dark theme" }).click();
      await expect(page.locator("html")).toHaveClass(/cds--g100/);
      await assertLayout(page, width, route);
    });
  }
}

test("drawer, backdrop, Escape, navigation, and desktop rail remain usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, "/");
  const open = page.getByRole("button", { name: "Open navigation" });
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(nav).toBeHidden();
  await open.click();
  await expect(nav).toBeInViewport();
  await expect(page.locator(".app-shell__body")).toHaveAttribute("inert", "");
  await expect(page.locator(".app-header .cds--header__global")).toHaveAttribute("inert", "");
  await expect(nav.getByRole("link", { name: "Dashboard" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(nav.getByRole("link", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Dashboard" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await page.locator(".cds--side-nav__overlay").click({ position: { x: 350, y: 100 } });
  await expect(nav).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await nav.getByRole("link", { name: "Customers" }).click();
  await expect(page).toHaveURL(/\/customers$/);
  await expect(nav).toBeHidden();

  await page.setViewportSize({ width: 768, height: 1024 });
  await ready(page, "/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(nav).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();

  await page.setViewportSize({ width: 1366, height: 768 });
  await ready(page, "/");
  await page.getByRole("button", { name: "Close navigation" }).click();
  await expect(page.locator(".app-shell__body")).toHaveCSS("margin-left", "48px");
  await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveAttribute("title", "Dashboard");
  await expect(page.locator(".app-sidebar .cds--side-nav__link-text").first()).toBeHidden();
  await assertLayout(page, 1366, "/");
});

test("dashboard filtering and mobile record details remain usable", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await ready(page, "/");
  const events = page.getByRole("region", { name: "Today's demonstration catering events" });
  await page.getByLabel("Event status").selectOption("In progress");
  await expect(events.getByRole("row")).toHaveCount(2);
  await expect(events.getByText("Family gathering · lunch")).toBeVisible();
  await page.getByLabel("Event status").selectOption("all");
  await page.getByRole("searchbox", { name: /Search today's demonstration catering events/i }).fill("Wedding");
  await expect(events.getByRole("row")).toHaveCount(2);
  await expect(events.getByText("Wedding reception · dinner")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("searchbox", { name: /Search today's demonstration catering events/i }).fill("");
  const cards = page.getByRole("region", { name: "Today's demonstration catering events cards" });
  await expect(cards.locator("article")).toHaveCount(3);
  await cards.locator("article").first().getByText("More details").click();
  await expect(cards.locator("article").first().getByText("Demo venue, Vijayawada")).toBeVisible();
});

test("large INR values and forms reflow at 200% effective desktop zoom", async ({ browser }) => {
  for (const width of [683, 960]) {
    const context = await browser.newContext({ viewport: { width, height: 540 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await ready(page, "/");
    await page.locator(".summary-tile__value").first().evaluate((element) => { element.textContent = "₹1,23,45,678.90"; });
    const amount = await page.locator(".summary-tile__value").first().evaluate((element) => ({ scroll: element.scrollWidth, client: element.clientWidth }));
    expect(amount.scroll).toBeLessThanOrEqual(amount.client);
    await assertLayout(page, width, "/");
    await ready(page, "/bookings/new");
    await assertLayout(page, width, "/bookings/new");
    await context.close();
  }
});

test("dashboard and booking form reflow at real 200% Chromium page zoom", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "Chromium profile zoom is specific to this browser.");
  test.setTimeout(60_000);
  for (const windowWidth of [1366, 1920]) {
    const profile = mkdtempSync(join(tmpdir(), "sla-crm-zoom-"));
    try {
      mkdirSync(join(profile, "Default"));
      const zoomLevel = Math.log(2) / Math.log(1.2);
      writeFileSync(join(profile, "Default", "Preferences"), JSON.stringify({ partition: { default_zoom_level: { x: zoomLevel } } }));
      const context = await chromium.launchPersistentContext(profile, {
        channel: "chromium",
        viewport: null,
        deviceScaleFactor: undefined,
        baseURL: "http://localhost:3000",
        args: [`--window-size=${windowWidth},900`],
      });
      try {
        const page = context.pages()[0] ?? await context.newPage();
        await ready(page, "/");
        const metrics = await page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }));
        expect(metrics.width).toBe(windowWidth / 2);
        expect(metrics.dpr).toBe(2);
        await page.locator(".summary-tile__value").first().evaluate((element) => { element.textContent = "₹1,23,45,678.90"; });
        await assertLayout(page, metrics.width, "/");
        await ready(page, "/bookings/new");
        await assertLayout(page, metrics.width, "/bookings/new");
      } finally {
        await context.close();
      }
    } finally {
      rmSync(profile, { recursive: true, force: true });
    }
  }
});

test("captures Phase 1.10 visual evidence", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "Screenshot evidence is captured in Chromium.");
  test.setTimeout(120_000);
  mkdirSync(screenshots, { recursive: true });
  await page.emulateMedia({ colorScheme: "light" });
  const shot = async (name: string, width: number, height: number, route: string, dark: boolean) => {
    await page.setViewportSize({ width, height });
    await ready(page, route);
    const current = await page.locator("html").getAttribute("class");
    if ((current?.includes("cds--g100") ?? false) !== dark) {
      await page.getByRole("button", { name: /Switch to (dark|light) theme/ }).click();
    }
    await expect(page.locator("html")).toHaveClass(dark ? /cds--g100/ : /cds--g10/);
    await page.screenshot({ path: resolve(screenshots, name), fullPage: true, animations: "disabled", caret: "initial" });
  };
  await shot("mobile-320-dark.png", 320, 480, "/", true);
  await shot("mobile-390-light.png", 390, 844, "/", false);
  await shot("mobile-390-dark.png", 390, 844, "/", true);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeInViewport();
  await page.screenshot({ path: resolve(screenshots, "mobile-navigation-open.png"), animations: "disabled", caret: "initial" });
  await shot("tablet-dashboard.png", 768, 1024, "/", false);
  await shot("desktop-1366-light.png", 1366, 768, "/", false);
  await shot("desktop-1920-dark.png", 1920, 1080, "/", true);
  await page.getByRole("button", { name: "Close navigation" }).click();
  await page.screenshot({ path: resolve(screenshots, "desktop-sidebar-collapsed.png"), animations: "disabled", caret: "initial" });
  await shot("mobile-booking-form.png", 390, 844, "/bookings/new", false);
  await shot("desktop-booking-form.png", 1366, 768, "/bookings/new", false);
});
