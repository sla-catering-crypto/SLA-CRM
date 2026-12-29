import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadDashboardCompletionCount } from "@/features/dashboard/activity-queries";

describe("overdue dashboard session request", () => {
  it("embeds the booking filtered by status and requests only the exact HEAD count", async () => {
    let observed: URL | undefined;
    let method: string | undefined;
    const client = createClient("https://synthetic.invalid", "synthetic-placeholder", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: async (input, init) => {
        observed = new URL(String(input)); method = init?.method;
        // Model the PostgREST embedded-filter contract that the old query broke.
        if (!observed.searchParams.get("select")?.includes("bookings!inner(")) return new Response(null, { status: 400 });
        return new Response(null, { status: 200, headers: { "content-range": "0-0/7" } });
      } },
    });
    const result = await loadDashboardCompletionCount(client, new Date("2026-12-28T12:00:00Z"));
    expect(result.error).toBeNull(); expect(result.count).toBe(7); expect(result.data).toBeNull();
    expect(method).toBe("HEAD");
    expect(observed?.pathname).toBe("/rest/v1/booking_sessions");
    expect(observed?.searchParams.get("bookings.booking_status")).toBe("eq.confirmed");
    expect(observed?.searchParams.get("session_status")).toBe("eq.scheduled");
    expect(observed?.searchParams.get("ends_at")).toBe("lt.2026-12-28T12:00:00.000Z");
  });
});
