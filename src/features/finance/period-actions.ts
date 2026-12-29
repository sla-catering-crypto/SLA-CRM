"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { indiaDateKey } from "@/features/calendar/model";

export type PeriodActionState = { ok: boolean; message: string };
const initialFailure = (message: string): PeriodActionState => ({ ok: false, message });
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/);
const requestSchema = z.string().uuid();

function monthEnd(periodStart: string) {
  const [year, month] = periodStart.split("-").map(Number);
  return `${year}-${String(month).padStart(2, "0")}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;
}

export async function closeFinancialPeriod(_previous: PeriodActionState, form: FormData): Promise<PeriodActionState> {
  const period = monthSchema.safeParse(form.get("period_start"));
  const requestKey = requestSchema.safeParse(form.get("request_key"));
  const checklist = {
    accounts_reconciled: form.get("accounts_reconciled") === "on",
    missing_receipts_reviewed: form.get("missing_receipts_reviewed") === "on",
    unpaid_obligations_reviewed: form.get("unpaid_obligations_reviewed") === "on",
    unallocated_costs_reviewed: form.get("unallocated_costs_reviewed") === "on",
  };
  if (!period.success || !requestKey.success || Object.values(checklist).some((checked) => !checked)) {
    return initialFailure("Choose a prior month, review each item and submit again.");
  }
  const [todayYear, todayMonth] = indiaDateKey(new Date()).split("-").map(Number);
  const currentMonth = `${todayYear}-${String(todayMonth).padStart(2, "0")}-01`;
  if (period.data >= currentMonth) return initialFailure("Only a previous month can be closed.");

  const { supabase } = await requireOwner();
  const endDate = monthEnd(period.data);
  const [{ data: accountData, error: accountsError }, { data: reconciliations, error: reconciliationError }] = await Promise.all([
    supabase.rpc("get_payment_accounts"),
    supabase.from("account_reconciliations").select("account_id,as_of_date,system_balance,actual_balance,difference,reconciliation_code")
      .eq("as_of_date", endDate).order("id", { ascending: false }),
  ]);
  if (accountsError || reconciliationError) return initialFailure("Account reconciliation data is unavailable. Verify Phase 5 installation and owner RLS access.");
  const accounts = ((accountData as { accounts?: Array<{ id: string; active: boolean; account_name: string }> } | null)?.accounts ?? [])
    .filter((account) => account.active)
    .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const byAccount = new Map((reconciliations ?? []).map((row) => [row.account_id, row]));
  if (!accounts.length) return initialFailure("Create and reconcile the business accounts before closing a financial month.");
  const missing = accounts.filter((account) => {
    const row = byAccount.get(account.id);
    return !row || !new Decimal(String(row.difference)).isZero() || !new Decimal(String(row.system_balance)).eq(String(row.actual_balance));
  });
  if (missing.length) return initialFailure(`Reconcile every active account to ${endDate} with a zero difference before closing. ${missing.length} account(s) still need review.`);
  const reconciliationSnapshot = {
    period_end: endDate,
    accounts: accounts.map((account) => {
      const row = byAccount.get(account.id)!;
      return { account_id: account.id, reconciliation_code: row.reconciliation_code, system_balance: String(row.system_balance), actual_balance: String(row.actual_balance), difference: String(row.difference) };
    }),
  };
  const request = { periodStart: period.data, reconciliationSnapshot, checklist };
  const requestHash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const { error } = await supabase.rpc("close_financial_period", {
    p_period_start: period.data,
    p_reconciliation_snapshot: reconciliationSnapshot,
    p_review_checklist: checklist,
    p_request_key: requestKey.data,
    p_request_hash: requestHash,
  });
  if (error) return initialFailure(error.message.includes("Phase 5 acceptance") ? "Financial period closing remains locked until hosted Phase 5 acceptance passes." : "The period could not be closed. Verify the Phase 10 migration and reload current records.");
  revalidatePath("/finance/periods");
  revalidatePath("/finance/monthly-summary");
  revalidatePath("/reports/monthly");
  return { ok: true, message: `The month ending ${endDate} was closed with zero account reconciliation differences.` };
}

export async function reopenFinancialPeriod(_previous: PeriodActionState, form: FormData): Promise<PeriodActionState> {
  const period = monthSchema.safeParse(form.get("period_start"));
  const requestKey = requestSchema.safeParse(form.get("request_key"));
  const reason = z.string().trim().min(5).max(1000).safeParse(form.get("reason"));
  if (!period.success || !requestKey.success || !reason.success) return initialFailure("Enter a reason of at least five characters.");
  const { supabase } = await requireOwner();
  const request = { periodStart: period.data, reason: reason.data };
  const requestHash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const { error } = await supabase.rpc("reopen_financial_period", {
    p_period_start: period.data,
    p_reason: reason.data,
    p_request_key: requestKey.data,
    p_request_hash: requestHash,
  });
  if (error) return initialFailure(error.message.includes("Phase 5 acceptance") ? "Financial period reopening remains locked until hosted Phase 5 acceptance passes." : "The period could not be reopened. Verify the Phase 10 migration and current period status.");
  revalidatePath("/finance/periods");
  revalidatePath("/finance/monthly-summary");
  revalidatePath("/reports/monthly");
  return { ok: true, message: `The month beginning ${period.data} was reopened. Its closure history remains recorded.` };
}
