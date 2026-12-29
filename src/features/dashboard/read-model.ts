import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { loadFinanceSnapshot, type FinanceSnapshot } from "@/features/finance/read-model";
import { recordServerPerformance } from "@/lib/performance/supabase-fetch";

type DashboardMovement = {
  id: string;
  transaction_code: string;
  transaction_date: string;
  movement_type: string;
  amount: string;
  counterparty_name?: string;
};

export type DashboardFinanceSummary = {
  available: boolean;
  message: string;
  earnedRevenue: string;
  incurredExpenses: string;
  operatingResult: string;
  customerOutstanding: string;
  supplierOutstanding: string;
  staffOutstanding: string;
  movements: DashboardMovement[];
};

const moneyPattern = /^-?\d+(?:\.\d{1,2})?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function money(value: unknown): value is string {
  return typeof value === "string" && moneyPattern.test(value);
}

export function parseDashboardFinanceSummary(value: unknown): DashboardFinanceSummary | null {
  if (!isRecord(value)
    || !money(value.earned_revenue)
    || !money(value.incurred_expenses)
    || !money(value.operating_result)
    || !money(value.customer_outstanding)
    || !money(value.supplier_outstanding)
    || !money(value.staff_outstanding)
    || !Array.isArray(value.movements)) return null;

  const movements: DashboardMovement[] = [];
  for (const item of value.movements) {
    if (!isRecord(item)
      || typeof item.id !== "string"
      || item.id.length === 0
      || typeof item.transaction_code !== "string"
      || typeof item.transaction_date !== "string"
      || typeof item.movement_type !== "string"
      || !money(item.amount)) return null;
    movements.push({
      id: item.id,
      transaction_code: item.transaction_code,
      transaction_date: item.transaction_date,
      movement_type: item.movement_type,
      amount: item.amount,
      ...(typeof item.counterparty_name === "string" ? { counterparty_name: item.counterparty_name } : {}),
    });
  }

  return {
    available: true,
    message: "",
    earnedRevenue: value.earned_revenue,
    incurredExpenses: value.incurred_expenses,
    operatingResult: value.operating_result,
    customerOutstanding: value.customer_outstanding,
    supplierOutstanding: value.supplier_outstanding,
    staffOutstanding: value.staff_outstanding,
    movements,
  };
}

function fromSnapshot(snapshot: FinanceSnapshot): DashboardFinanceSummary {
  return {
    available: snapshot.available,
    message: snapshot.message,
    earnedRevenue: snapshot.earnedRevenue,
    incurredExpenses: snapshot.incurredExpenses,
    operatingResult: snapshot.operatingResult,
    customerOutstanding: snapshot.customerOutstanding,
    supplierOutstanding: snapshot.supplierOutstanding,
    staffOutstanding: snapshot.staffOutstanding,
    movements: snapshot.movements.map((movement) => ({
      id: String(movement.id ?? ""),
      transaction_code: String(movement.transaction_code ?? ""),
      transaction_date: String(movement.transaction_date ?? ""),
      movement_type: String(movement.movement_type ?? ""),
      amount: String(movement.amount ?? "0.00"),
      counterparty_name: String(movement.counterparty_name ?? ""),
    })),
  };
}

export async function loadDashboardFinanceSummary(
  supabase: SupabaseClient,
  start: string,
  end: string,
  accountantView: boolean,
): Promise<DashboardFinanceSummary> {
  if (accountantView) return fromSnapshot(await loadFinanceSnapshot(supabase, start, end));

  const startedAt = performance.now();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  const { data, error } = await supabase.rpc("get_dashboard_finance_summary", {
    p_start_date: start,
    p_end_date: end,
  });
  const parsed = error ? null : parseDashboardFinanceSummary(data);
  recordServerPerformance("dashboard_finance_summary_rpc", startedAt, { supabase_requests: 1, fallback_used: parsed ? 0 : 1 }, correlationId);
  if (parsed) return parsed;

  // Keep existing, exact calculation behavior until the reviewed hosted RPC is installed.
  return fromSnapshot(await loadFinanceSnapshot(supabase, start, end));
}
