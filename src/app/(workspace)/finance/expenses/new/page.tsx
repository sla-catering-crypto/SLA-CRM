import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { ExpenseForm } from "@/features/finance/expense-form";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";

export default async function NewExpensePage() {
  const { supabase } = await requireOwner();
  const [supplierResult, categoryResult, bookingResult, sessionResult, accountResult, readinessResult, billsResult] = await Promise.all([
    supabase.from("suppliers").select("id,supplier_code,shop_name").eq("active", true).order("shop_name").limit(500),
    supabase.from("expense_categories").select("id,category_key,label,cost_group").eq("active", true).order("display_order"),
    supabase.from("bookings").select("id,booking_code,booking_type,booking_status").in("booking_status", ["confirmed", "in_progress", "completed"]).order("created_at", { ascending: false }).limit(500),
    supabase.from("booking_sessions").select("id,booking_id,session_name,starts_at,pricing_mode,billable_plates,plate_rate,fixed_fee,session_status").neq("session_status", "cancelled").order("starts_at", { ascending: false }).limit(1500),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_finance_readiness"),
    supabase.from("expenses").select("expense_code,supplier_id,supplier_name_snapshot,bill_number,purchase_date").neq("bill_number", "").limit(5000),
  ]);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsedAccounts?.success ? parsedAccounts.data.accounts : [];
  const upiAccounts = parsedAccounts?.success ? parsedAccounts.data.upi_accounts : [];
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const errors = [supplierResult.error, categoryResult.error, bookingResult.error, sessionResult.error, accountResult.error, readinessResult.error, billsResult.error].some(Boolean);
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title="Add expense" current="Expenses" description="Record a purchase once, then track its bill, allocations and actual settlements." actions={<Link href="/finance/expenses" className="cds--btn cds--btn--tertiary">Back to expenses</Link>} />
    {readiness?.phase5_enabled !== true ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Financial posting is locked" subtitle="Expense posting requires verified hosted Phase 3.14 and Phase 4 owner acceptance. This guard is enforced by the database." /> : null}
    {errors || !parsedAccounts?.success ? <InlineNotification kind="error" lowContrast hideCloseButton title="Finance setup is unavailable" subtitle="Check Phase 5 database installation and owner read policies before saving a financial record." /> : null}
    <ExpenseForm suppliers={supplierResult.data ?? []} categories={categoryResult.data ?? []} bookings={bookingResult.data ?? []}
      sessions={sessionResult.data ?? []} accounts={accounts} upiAccounts={upiAccounts} existingBills={billsResult.data ?? []} postingEnabled={readiness?.phase5_enabled === true} />
  </div></PageContainer>;
}
