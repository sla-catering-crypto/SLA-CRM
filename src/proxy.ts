import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { supabaseConfig } from "@/lib/supabase/config";
import { createInstrumentedSupabaseFetch } from "@/lib/performance/supabase-fetch";
import { buildContentSecurityPolicy } from "@/lib/security/content-security-policy";

export function hasSupabaseAuthCookie(cookies: ReadonlyArray<{ name: string }>): boolean {
  return cookies.some(({ name }) => /^sb-[a-z0-9-]+-auth-token(?:\.\d+)?$/i.test(name));
}

export async function proxy(request: NextRequest) {
  const startedAt = performance.now();
  const correlationId = globalThis.crypto.randomUUID();
  const nonce = Buffer.from(randomUUID()).toString("base64");
  const contentSecurityPolicy = buildContentSecurityPolicy(nonce, {
    development: process.env.NODE_ENV === "development",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-sla-request-id", correlationId);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const finish = (state: string) => {
    response.headers.set("x-sla-request-id", correlationId);
    response.headers.set("Content-Security-Policy", contentSecurityPolicy);
    if (request.headers.get("accept")?.includes("text/html") || hasSupabaseAuthCookie(request.cookies.getAll())) {
      response.headers.set("Cache-Control", "private, no-store");
    }
    if (process.env.NODE_ENV === "development" || process.env.SLA_PERF_LOG === "1") {
      console.info(JSON.stringify({
        event: "sla.performance.proxy",
        correlation_id: correlationId,
        state,
        duration_ms: Math.round((performance.now() - startedAt) * 10) / 10,
      }));
    }
    return response;
  };

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return finish("supabase_not_configured");
  // Refresh and validate existing sessions in Proxy. Anonymous requests have
  // no auth work to perform, so avoid constructing a client for those requests.
  if (!hasSupabaseAuthCookie(request.cookies.getAll())) return finish("no_session_cookie");

  const { url, key } = supabaseConfig();
  const supabase = createServerClient(url, key, {
    global: { fetch: createInstrumentedSupabaseFetch(globalThis.fetch, correlationId) },
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(items) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        requestHeaders.set("cookie", request.cookies.toString());
        response = NextResponse.next({ request: { headers: requestHeaders } });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        response.headers.set("x-sla-request-id", correlationId);
      },
    },
  });
  // Protected server functions still call getUser() for fresh revocation checks.
  await supabase.auth.getClaims();
  return finish("session_checked");
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };
