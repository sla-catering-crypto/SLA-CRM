import { describe, expect, it } from "vitest";
import { labelSupabaseRequest } from "@/lib/performance/supabase-fetch";
import { parseDashboardFinanceSummary } from "@/features/dashboard/read-model";
import { hasSupabaseAuthCookie } from "@/proxy";

describe("Supabase request timing labels", () => {
  it("keeps RPC names while dropping query values", () => {
    expect(labelSupabaseRequest("https://project.supabase.co/rest/v1/rpc/get_monthly_budget_summary?month=2026-12&token=hidden"))
      .toBe("rpc.get_monthly_budget_summary");
  });

  it("never includes private storage object paths", () => {
    expect(labelSupabaseRequest("https://project.supabase.co/storage/v1/object/private/sla-private-bills/private-user/bill.pdf"))
      .toBe("storage.request");
  });

  it("labels Auth requests without exposing credentials", () => {
    expect(labelSupabaseRequest("https://project.supabase.co/auth/v1/token?grant_type=password"))
      .toBe("auth.token");
  });
});

describe("Supabase auth-cookie detection", () => {
  it("skips session refresh when no Supabase session cookie exists", () => {
    expect(hasSupabaseAuthCookie([{ name: "theme" }, { name: "sla-crm.navigation" }])).toBe(false);
  });

  it("recognizes normal and chunked Supabase session cookies", () => {
    expect(hasSupabaseAuthCookie([{ name: "sb-rjjhcmoquthgzwxlmmlq-auth-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-rjjhcmoquthgzwxlmmlq-auth-token.0" }])).toBe(true);
  });

  it("does not treat unrelated Supabase cookies as an auth session", () => {
    expect(hasSupabaseAuthCookie([{ name: "sb-rjjhcmoquthgzwxlmmlq-auth-token-code-verifier" }])).toBe(false);
  });
});

describe("dashboard finance summary payload", () => {
  it("preserves server numeric text without floating-point conversion", () => {
    const parsed = parseDashboardFinanceSummary({
      earned_revenue: "123456789012.30",
      incurred_expenses: "1.20",
      operating_result: "123456789011.10",
      customer_outstanding: "0.00",
      supplier_outstanding: "3.40",
      staff_outstanding: "0.00",
      movements: [{ id: "a99233a6-e497-415c-a535-160622b84e28", transaction_code: "SLA-T-001", transaction_date: "2026-12-01", movement_type: "customer_payment", amount: "10.00", counterparty_name: "Synthetic customer" }],
    });

    expect(parsed?.earnedRevenue).toBe("123456789012.30");
    expect(parsed?.movements[0]?.id).toBe("a99233a6-e497-415c-a535-160622b84e28");
    expect(parsed?.movements[0]?.amount).toBe("10.00");
  });

  it("rejects incomplete or non-decimal server payloads", () => {
    expect(parseDashboardFinanceSummary({ earned_revenue: "0.00" })).toBeNull();
    expect(parseDashboardFinanceSummary({
      earned_revenue: "1e5", incurred_expenses: "0.00", operating_result: "0.00",
      customer_outstanding: "0.00", supplier_outstanding: "0.00", staff_outstanding: "0.00", movements: [{ transaction_code: "SLA-T-001", transaction_date: "2026-12-01", movement_type: "customer_payment", amount: "10.00" }],
    })).toBeNull();
  });
});
