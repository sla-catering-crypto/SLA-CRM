import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { supabaseConfig } from "./config";
import { createInstrumentedSupabaseFetch } from "@/lib/performance/supabase-fetch";

export async function createSupabaseServerClient() {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const { url, key } = supabaseConfig();
  return createServerClient(url, key, {
    global: { fetch: createInstrumentedSupabaseFetch(globalThis.fetch, requestHeaders.get("x-sla-request-id") ?? undefined) },
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(items) {
        try { items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
        catch { /* Server Components cannot set cookies; proxy refreshes them. */ }
      },
    },
  });
}
