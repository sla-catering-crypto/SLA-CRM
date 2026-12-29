import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const original = read("supabase/migrations/20261228002400_024_phase5_acceptance_workflow.sql");
const repair = read("supabase/migrations/20261228002500_025_fix_phase5_acceptance_time.sql");
const runnerBody = (sql: string) => sql.slice(sql.indexOf("function public.run_phase5_acceptance_tests()")).split("$$")[1];
const oldBody = runnerBody(original);
const newBody = runnerBody(repair);
const md5 = (value: string) => createHash("md5").update(value).digest("hex");

describe("Phase 5 acceptance time repair", () => {
  it("keeps the guarded source hashes and SQL Editor copy consistent", () => {
    expect(repair).toContain(`source_hash <> '${md5(oldBody)}'`);
    expect(repair).toContain(`<> '${md5(newBody)}'`);
    expect(read("supabase/manual/repair_phase5_acceptance_time.sql")).toBe(repair);
  });

  it("changes only the runner clock, preserving its assertions, rollback and owner guard", () => {
    const declaration = /  -- Use one IST instant[^\n]*\n  acceptance_local[^\n]*\n  acceptance_day[^\n]*\n  acceptance_time[^\n]*\n/;
    const restored = newBody.replace(declaration, "")
      .replace(/\bacceptance_day\b/g, "current_date")
      .replace(/\bacceptance_time\b/g, "current_time");
    expect(restored).toBe(oldBody);
    expect(repair).toContain("revoke all on function public.run_phase5_acceptance_tests() from public, anon;");
    expect(repair).toContain("Phase 5 posting must still be disabled");
  });

  it("uses a typed IST time for every affected workflow and a matching local date", () => {
    expect(newBody).toContain("acceptance_local timestamp := current_timestamp at time zone 'Asia/Kolkata'");
    expect(newBody).toContain("acceptance_day date := acceptance_local::date");
    expect(newBody).toContain("acceptance_time time without time zone := acceptance_local::time");
    expect(newBody).not.toMatch(/\bcurrent_(time|date)\b/);
    for (const rpc of ["confirm_booking_with_payment_details", "record_staff_salary_payment", "record_supplier_payment", "record_owner_transaction", "transfer_funds"]) {
      const calls = [...newBody.matchAll(new RegExp(`(?::=\\s*|perform\\s+)public\\.${rpc}\\(([^;]+)\\);`, "g"))];
      expect(calls.length, rpc).toBeGreaterThan(0);
      for (const [, args] of calls) {
        // The intentionally empty zero-advance call has no payment date/time.
        if (rpc === "confirm_booking_with_payment_details" && args.startsWith("booking_payload,0,")) continue;
        expect(args, rpc).toContain("acceptance_day,acceptance_time");
      }
    }
  });
});
