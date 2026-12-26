import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";

const enabled = process.env.RUN_HOSTED_RLS_TESTS === "1";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

describe.skipIf(!enabled || !url || !key)("hosted anonymous RLS", () => {
  const client = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  for (const table of ["profiles", "business_settings", "user_preferences", "audit_logs", "mutation_requests"]) {
    it(`denies anonymous reads of ${table}`, async () => {
      const { data, error } = await client.from(table).select("*");
      expect(error !== null || data?.length === 0).toBe(true);
    });
  }
});
