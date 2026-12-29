import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const baseUrl = process.env.SLA_PROFILE_BASE_URL ?? "http://127.0.0.1:3100";
const runs = Math.max(3, Math.min(30, Number(process.env.SLA_PROFILE_RUNS ?? 7)));
const storageStatePath = process.env.SLA_PROFILE_STORAGE_STATE
  ? resolve(process.env.SLA_PROFILE_STORAGE_STATE)
  : null;
if (storageStatePath && !existsSync(storageStatePath)) {
  throw new Error("The configured Playwright storage state file does not exist.");
}

const routes = [
  ["login", "/login"],
  ["dashboard", "/"],
  ["customers", "/customers"],
  ["new_booking", "/bookings/new"],
  ["booking_details", "/bookings"],
  ["outside_vanta", "/outside-vanta"],
  ["staff", "/outside-vanta/staff-payments"],
  ["finance", "/finance"],
  ["expenses", "/finance/expenses"],
  ["transactions", "/finance/transactions"],
  ["accounts", "/finance/accounts"],
  ["suppliers", "/finance/suppliers"],
  ["calendar", "/calendar"],
  ["budgets", "/budgets"],
  ["reports", "/reports"],
  ["documents", "/documents"],
  ["notifications", "/notifications"],
  ["settings", "/settings"],
];

const percentile = (values, fraction) => {
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.max(0, Math.ceil(ordered.length * fraction) - 1)];
};
const summarize = (samples) => ({
  sample_count: samples.length,
  median_ms: Number(percentile(samples.map((sample) => sample.navigation_ms), 0.5).toFixed(1)),
  p95_ms: samples.length >= 20 ? Number(percentile(samples.map((sample) => sample.navigation_ms), 0.95).toFixed(1)) : null,
  observed_max_ms: Number(Math.max(...samples.map((sample) => sample.navigation_ms)).toFixed(1)),
  warm_reload_median_ms: Number(percentile(samples.map((sample) => sample.warm_reload_ms), 0.5).toFixed(1)),
  warm_reload_p95_ms: samples.length >= 20 ? Number(percentile(samples.map((sample) => sample.warm_reload_ms), 0.95).toFixed(1)) : null,
  warm_reload_observed_max_ms: Number(Math.max(...samples.map((sample) => sample.warm_reload_ms)).toFixed(1)),
  median_ttfb_ms: Number(percentile(samples.map((sample) => sample.ttfb_ms), 0.5).toFixed(1)),
  median_dom_content_loaded_ms: Number(percentile(samples.map((sample) => sample.dom_content_loaded_ms), 0.5).toFixed(1)),
  median_lcp_ms: (() => {
    const observed = samples.map((sample) => sample.lcp_ms).filter((value) => value !== null);
    return observed.length ? Number(percentile(observed, 0.5).toFixed(1)) : null;
  })(),
  median_js_transfer_bytes: percentile(samples.map((sample) => sample.js_transfer_bytes), 0.5),
  median_css_transfer_bytes: percentile(samples.map((sample) => sample.css_transfer_bytes), 0.5),
  warm_js_transfer_bytes: percentile(samples.map((sample) => sample.warm_js_transfer_bytes), 0.5),
  warm_css_transfer_bytes: percentile(samples.map((sample) => sample.warm_css_transfer_bytes), 0.5),
  median_browser_request_count: percentile(samples.map((sample) => sample.browser_request_count), 0.5),
  median_supabase_browser_request_count: percentile(samples.map((sample) => sample.supabase_browser_request_count), 0.5),
  browser_console_error_samples: samples.reduce((sum, sample) => sum + sample.browser_console_errors, 0),
});

const browser = await chromium.launch({ headless: true });
const output = {
  base_url_origin: new URL(baseUrl).origin,
  run_count: runs,
  authenticated_state_loaded: Boolean(storageStatePath),
  created_at: new Date().toISOString(),
  routes: {},
};

try {
  for (const [name, path] of routes) {
    const samples = [];
    let authenticatedSamples = 0;
    for (let run = 0; run < runs; run += 1) {
      const context = await browser.newContext({
        ...(storageStatePath ? { storageState: storageStatePath } : {}),
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      await page.addInitScript(() => {
        window.__slaLargestContentfulPaint = null;
        try {
          new PerformanceObserver((list) => {
            const latest = list.getEntries().at(-1);
            if (latest) window.__slaLargestContentfulPaint = latest.startTime;
          }).observe({ type: "largest-contentful-paint", buffered: true });
        } catch { /* Browser may not support the LCP entry type. */ }
      });
      let browserRequests = 0;
      let supabaseBrowserRequests = 0;
      let browserConsoleErrors = 0;
      page.on("request", (request) => {
        browserRequests += 1;
        try {
          const requestUrl = new URL(request.url());
          if (requestUrl.hostname.endsWith("supabase.co")) supabaseBrowserRequests += 1;
        } catch { /* Non-URL requests are omitted from host counting. */ }
      });
      page.on("console", (message) => { if (message.type() === "error") browserConsoleErrors += 1; });
      page.on("pageerror", () => { browserConsoleErrors += 1; });

      const startedAt = performance.now();
      let response;
      try {
        response = await page.goto(new URL(path, baseUrl).toString(), { waitUntil: "domcontentloaded", timeout: 45000 });
      } catch {
        await context.close();
        continue;
      }
      const navigationMs = performance.now() - startedAt;
      const readBrowserTiming = () => page.evaluate(() => {
        const entry = performance.getEntriesByType("navigation")[0];
        const resources = performance.getEntriesByType("resource");
        return {
          ttfb: entry ? entry.responseStart : 0,
          domContentLoaded: entry ? entry.domContentLoadedEventEnd : 0,
          lcp: window.__slaLargestContentfulPaint ?? null,
          jsTransferBytes: resources.filter((resource) => /\.m?js(?:$|\?)/.test(resource.name)).reduce((sum, resource) => sum + (resource.transferSize || resource.encodedBodySize), 0),
          cssTransferBytes: resources.filter((resource) => /\.css(?:$|\?)/.test(resource.name)).reduce((sum, resource) => sum + (resource.transferSize || resource.encodedBodySize), 0),
          warmJsTransferBytes: resources.filter((resource) => /\.m?js(?:$|\?)/.test(resource.name)).reduce((sum, resource) => sum + resource.transferSize, 0),
          warmCssTransferBytes: resources.filter((resource) => /\.css(?:$|\?)/.test(resource.name)).reduce((sum, resource) => sum + resource.transferSize, 0),
        };
      });
      const coldTiming = await readBrowserTiming();
      const coldBrowserRequestCount = browserRequests;
      const coldSupabaseBrowserRequestCount = supabaseBrowserRequests;
      await page.waitForTimeout(100);
      const paintedTiming = await readBrowserTiming();
      const expectedUrl = new URL(path, baseUrl);
      const actualUrl = new URL(page.url());
      const reachedRequestedPath = actualUrl.pathname === expectedUrl.pathname;
      if (reachedRequestedPath) authenticatedSamples += 1;
      const warmStartedAt = performance.now();
      try { await page.goto(expectedUrl.toString(), { waitUntil: "domcontentloaded", timeout: 45000 }); } catch { /* The cold result remains usable. */ }
      const warmReloadMs = performance.now() - warmStartedAt;
      const warmTiming = await readBrowserTiming();
      samples.push({
        navigation_ms: navigationMs,
        warm_reload_ms: warmReloadMs,
        ttfb_ms: coldTiming.ttfb,
        dom_content_loaded_ms: coldTiming.domContentLoaded,
        lcp_ms: paintedTiming.lcp,
        js_transfer_bytes: coldTiming.jsTransferBytes,
        css_transfer_bytes: coldTiming.cssTransferBytes,
        warm_js_transfer_bytes: warmTiming.warmJsTransferBytes,
        warm_css_transfer_bytes: warmTiming.warmCssTransferBytes,
        browser_request_count: coldBrowserRequestCount,
        supabase_browser_request_count: coldSupabaseBrowserRequestCount,
        browser_console_errors: browserConsoleErrors,
        reached_requested_path: reachedRequestedPath,
        status: response?.status() ?? null,
      });
      await context.close();
    }
    output.routes[name] = samples.length
      ? { ...summarize(samples), samples_reaching_requested_path: authenticatedSamples }
      : { sample_count: 0, error: "No navigation sample completed." };
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(output, null, 2));
