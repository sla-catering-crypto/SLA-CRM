type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

/** Returns a schema-level label only. URL query strings and storage object paths stay private. */
export function labelSupabaseRequest(input: FetchInput): string {
  try {
    const rawUrl = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
    const pathname = new URL(rawUrl).pathname;
    const segments = pathname.split("/").filter(Boolean);

    if (segments[0] === "auth" && segments[1] === "v1") return `auth.${segments[2] ?? "request"}`;
    if (segments[0] === "rest" && segments[1] === "v1") {
      if (segments[2] === "rpc") return `rpc.${segments[3] ?? "request"}`;
      return `table.${segments[2] ?? "request"}`;
    }
    if (segments[0] === "storage" && segments[1] === "v1") return "storage.request";
    return "supabase.request";
  } catch {
    return "supabase.request";
  }
}

const performanceLoggingEnabled = () => process.env.NODE_ENV === "development" || process.env.SLA_PERF_LOG === "1";
export const startServerTimer = () => performance.now();

/** Server-only Supabase timing. It records no request body, token, query values, or object path. */
export function createInstrumentedSupabaseFetch(baseFetch: typeof fetch = globalThis.fetch, correlationId?: string): typeof fetch {
  return async (input: FetchInput, init?: FetchInit) => {
    if (!performanceLoggingEnabled()) return baseFetch(input, init);

    const startedAt = performance.now();
    const operation = labelSupabaseRequest(input);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    try {
      const response = await baseFetch(input, init);
      console.info(JSON.stringify({
        event: "sla.performance.supabase",
        ...(correlationId ? { correlation_id: correlationId } : {}),
        operation,
        method,
        status: response.status,
        duration_ms: Math.round((performance.now() - startedAt) * 10) / 10,
      }));
      return response;
    } catch (error) {
      console.info(JSON.stringify({
        event: "sla.performance.supabase",
        ...(correlationId ? { correlation_id: correlationId } : {}),
        operation,
        method,
        status: "network_error",
        duration_ms: Math.round((performance.now() - startedAt) * 10) / 10,
      }));
      throw error;
    }
  };
}

export function recordServerPerformance(operation: string, startedAt: number, details: Record<string, number> = {}, correlationId?: string) {
  if (!performanceLoggingEnabled()) return;
  console.info(JSON.stringify({
    event: "sla.performance.server",
    ...(correlationId ? { correlation_id: correlationId } : {}),
    operation,
    duration_ms: Math.round((performance.now() - startedAt) * 10) / 10,
    ...details,
  }));
}
