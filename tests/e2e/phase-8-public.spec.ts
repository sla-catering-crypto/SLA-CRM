import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("PWA manifest uses the SLA application identity and public icon assets", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest.name).toBe("Sri Lakshmi Ammavari Catering CRM");
  expect(manifest.short_name).toBe("SLA CRM");
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/");
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBeTruthy();
});

test("offline fallback is public, generic and never claims financial writes were saved", async ({ page }, testInfo) => {
  await page.goto("/offline.html");
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  await expect(page.getByText("Payment and financial changes are never saved for background submission.")).toBeVisible();
  await mkdir("artifacts/phase-8", { recursive: true });
  await page.screenshot({ path: `artifacts/phase-8/offline-fallback-${testInfo.project.name}.png`, fullPage: true });
});

test("service worker caches only the public offline shell and icons", async ({ page }) => {
  await page.goto("/login");
  const result = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const cacheNames = await caches.keys();
    const cache = await caches.open("sla-crm-public-shell-v1");
    const urls = (await cache.keys()).map((request) => new URL(request.url).pathname).sort();
    return { scope: registration.scope, cacheNames, urls };
  });
  expect(result.scope).toContain("/");
  expect(result.urls).toContain("/offline.html");
  expect(result.urls.every((url) => url.startsWith("/icons/") || url === "/offline.html")).toBeTruthy();
  expect(result.urls.some((url) => /customers|finance|bookings|supabase|api/i.test(url))).toBeFalsy();
});
