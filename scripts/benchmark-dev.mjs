const baseUrl = process.env.SLA_DEV_BENCHMARK_URL ?? "http://127.0.0.1:3101";
const routes = [
  ["login", "/login"],
  ["dashboard", "/"],
  ["customers", "/customers"],
  ["bookings", "/bookings"],
  ["outside_vanta", "/outside-vanta"],
  ["expenses", "/finance/expenses"],
  ["transactions", "/finance/transactions"],
  ["accounts", "/finance/accounts"],
  ["reports", "/reports"],
];

async function sample(path) {
  const startedAt = performance.now();
  const response = await fetch(new URL(path, baseUrl), { redirect: "manual", cache: "no-store" });
  const ttfbMs = performance.now() - startedAt;
  await response.arrayBuffer();
  return { status: response.status, ttfb_ms: Number(ttfbMs.toFixed(1)), total_ms: Number((performance.now() - startedAt).toFixed(1)) };
}

const results = [];
for (const [route, path] of routes) {
  try {
    const cold = await sample(path);
    const warm = [await sample(path), await sample(path)];
    results.push({ route, cold, warm_median_ttfb_ms: median(warm.map((item) => item.ttfb_ms)), warm_median_total_ms: median(warm.map((item) => item.total_ms)) });
  } catch (error) {
    results.push({ route, error: error instanceof Error ? error.name : "request_failed" });
  }
}
console.log(JSON.stringify({ origin: new URL(baseUrl).origin, measured_at: new Date().toISOString(), note: "Unauthenticated requests only; protected page data is not exercised.", results }, null, 2));

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  return Number(((sorted[0] + sorted[sorted.length - 1]) / 2).toFixed(1));
}
