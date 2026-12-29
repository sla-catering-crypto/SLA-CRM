import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { OwnerMovementForm } from "@/features/finance/movement-forms";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import { validDateKey } from "@/features/reports/range";
import { indiaDateKey } from "@/features/calendar/model";

type OwnerAnalytics = {
  contributions: string;
  withdrawals: string;
  net: string;
  months: Array<{ month: string; contributions: string; withdrawals: string; net: string }>;
};

export default async function OwnerTransactionsPage({ searchParams }: { searchParams: Promise<{ kind?: string; from?: string; to?: string }> }) {
  const query = await searchParams;
  const initialKind = query.kind === "withdrawal" ? "withdrawal" : "contribution";
  const today = indiaDateKey(new Date());
  const currentYear = today.slice(0, 4);
  const from = validDateKey(query.from) ? query.from : `${currentYear}-01-01`;
  const to = validDateKey(query.to) && query.to >= from ? query.to : today;
  const { supabase } = await requireOwner();
  const [accountResult, movementResult, readinessResult, analyticsResult] = await Promise.all([
    supabase.rpc("get_payment_accounts"),
    supabase.from("money_movements").select("id,transaction_code,movement_type,amount,account_id,payment_method,transaction_date,reference_number,notes,original_transaction_id")
      .in("movement_type", ["owner_contribution", "owner_withdrawal", "reversal"]).order("transaction_date", { ascending: false }).limit(2000),
    supabase.rpc("get_finance_readiness"),
    supabase.rpc("get_owner_movement_summary", { p_from_date: from, p_to_date: to }),
  ]);
  const parsed = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsed?.success ? parsed.data.accounts : [];
  const upiAccounts = parsed?.success ? parsed.data.upi_accounts : [];
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const analytics = !analyticsResult.error && analyticsResult.data && typeof analyticsResult.data === "object"
    ? analyticsResult.data as OwnerAnalytics : null;
  const moves = movementResult.data ?? [];
  const rows: ResponsiveTableRow[] = moves.map((move) => ({
    id: move.id,
    cells: [move.transaction_code, formatDate(move.transaction_date), move.movement_type.replaceAll("_", " "), formatINR(move.amount),
      accounts.find((account) => account.id === move.account_id)?.account_name ?? "Account unavailable", move.payment_method,
      move.reference_number || "—", move.original_transaction_id ? "Reversal" : "Posted"],
  }));
  const monthlyRows: ResponsiveTableRow[] = (analytics?.months ?? []).map((month) => ({
    id: month.month,
    cells: [month.month, formatINR(month.contributions), formatINR(month.withdrawals), formatINR(month.net)],
  }));
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title="Owner transactions" current="Owner Transactions" description="Owner contributions and withdrawals affect account funds only, never business revenue or operating expenses." />
    <form className="finance-filter-form" method="get" action="/finance/owner-transactions" aria-label="Owner movement analytics range">
      <div className="filter-field"><label htmlFor="owner-movements-from">From</label><input className="cds--text-input" id="owner-movements-from" name="from" type="date" defaultValue={from} /></div>
      <div className="filter-field"><label htmlFor="owner-movements-to">To</label><input className="cds--text-input" id="owner-movements-to" name="to" type="date" defaultValue={to} /></div>
      <input type="hidden" name="kind" value={initialKind} /><button className="cds--btn cds--btn--secondary" type="submit">Show period</button>
    </form>
    {analyticsResult.error || !analytics ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Owner movement analytics unavailable" subtitle="Install and verify Phase 10 migration 021. No totals are inferred from the latest history page." /> : <>
      <section className="summary-grid"><SummaryTile label="Owner contributions">{formatINR(analytics.contributions)}</SummaryTile><SummaryTile label="Owner withdrawals">{formatINR(analytics.withdrawals)}</SummaryTile><SummaryTile label="Net owner cash contribution">{formatINR(analytics.net)}</SummaryTile></section>
      {monthlyRows.length ? <ResponsiveDataTable label="Monthly owner contribution and withdrawal analysis" headers={["Month", "Contributions", "Withdrawals", "Net movement"]} rows={monthlyRows} searchable pageSize={12} monetaryColumns={[1, 2, 3]} /> : <p className="empty-state">No owner contributions or withdrawals were posted in this period.</p>}
    </>}
    <section className="form-section"><div className="form-section__heading"><h2>Record owner movement</h2><p>The active Super Admin session and database gate are checked for every request.</p></div>{accountResult.error || !parsed?.success ? <p>Accounts are unavailable. Verify Phase 3.13 account setup.</p> : <OwnerMovementForm accounts={accounts} upiAccounts={upiAccounts} initialKind={initialKind} postingEnabled={readiness?.phase5_enabled === true} />}</section>
    <section className="finance-section"><div className="finance-section__heading"><h2>Recent history</h2></div>{movementResult.error ? <p>Owner transaction history is unavailable.</p> : rows.length ? <ResponsiveDataTable label="Recent owner transaction history" headers={["Transaction ID", "Date", "Type", "Amount", "Account", "Method", "Reference", "Status"]} rows={rows} pageSize={20} searchable monetaryColumns={[3]} /> : <p>No owner transactions recorded.</p>}<p className="report-note">This table shows up to the 2,000 latest ledger entries. Period totals above come from the authorized database summary RPC.</p></section>
  </div></PageContainer>;
}
