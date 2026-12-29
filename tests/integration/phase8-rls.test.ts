import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

const enabled = process.env.RUN_HOSTED_RLS_TESTS === "1";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

describe.skipIf(!enabled || !url || !key)("Phase 8 anonymous access denial", () => {
  const client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  for (const table of ["notifications", "notification_preferences", "push_subscriptions", "notification_jobs", "notification_deliveries", "monthly_budgets", "budget_allocations", "budget_revisions", "budget_alerts"]) {
    it(`denies anonymous direct reads of ${table}`, async () => {
      const { error } = await client!.from(table).select("*").limit(1);
      expect(error?.code).toBe("42501");
    });
  }
  it("denies anonymous calls to budget and notification mutations", async () => {
    const summary = await client!.rpc("get_monthly_budget_summary", { p_year: 2026, p_month: 12 });
    const devices = await client!.rpc("list_push_devices");
    const preferences = await client!.rpc("notification_preferences_save", { p_preferences: {} });
    expect(summary.error?.code).toBe("42501");
    expect(devices.error?.code).toBe("42501");
    expect(preferences.error?.code).toBe("42501");
  });
});
