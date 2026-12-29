import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { FormSection, PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { QueryPagination } from "@/components/query-pagination";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { ReconciliationForm, TransferForm } from "@/features/finance/movement-forms";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import { headers } from "next/headers";
import { recordServerPerformance, startServerTimer } from "@/lib/performance/supabase-fetch";

const pageSize = 25;

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const routeStartedAt = startServerTimer();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  const query = await searchParams;
  const parsedPage = Number.parseInt(query.page ?? "1", 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 10000) : 1;
  const { supabase } = await requireOwner();
  const [accountResult, reconciliationResult, readinessResult] = await Promise.all([
    supabase.rpc("get_payment_accounts"),
    supabase.from("account_reconciliations").select("id,reconciliation_code,account_id,as_of_date,system_balance,actual_balance,difference,notes,reconciled_at", { count: "exact" }).order("as_of_date", { ascending: false }).order("id", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    supabase.rpc("get_finance_readiness"),
  ]);
  const parsed = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsed?.success ? parsed.data.accounts : [];
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const reconciliationRows: ResponsiveTableRow[] = (reconciliationResult.data ?? []).map((row) => ({ id: row.id,
    cells: [row.reconciliation_code, formatDate(row.as_of_date), accounts.find((account) => account.id === row.account_id)?.account_name ?? "Account unavailable", formatINR(row.system_balance), formatINR(row.actual_balance), formatINR(row.difference), row.notes || "—"] }));
  recordServerPerformance("finance.accounts.route", routeStartedAt, { database_requests: 3, returned_rows: reconciliationRows.length }, correlationId);
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Accounts" current="Accounts" description="Cash and bank accounts share one ledger. UPI is a linked payment method and has no independent balance." actions={<Link href="/settings/payment-accounts" className="cds--btn cds--btn--tertiary">Manage account details</Link>} />
    {accountResult.error || reconciliationResult.error || !parsed?.success ? <InlineNotification kind="error" lowContrast hideCloseButton title="Account data unavailable" subtitle="Verify the Phase 3.13 account RPC and Phase 5 reconciliation migration." /> : <>
      <section className="finance-account-grid">{accounts.filter((account) => account.active).map((account) => <article className="finance-account-card" key={account.id}><h2>{account.account_name}</h2><p>{account.account_type === "cash" ? "Cash" : "Bank"}{account.is_default ? " · Default" : ""}</p><strong>{formatINR(account.current_balance)}</strong><p>Opening balance {account.opening_balance_recorded ? `${formatINR(account.opening_balance ?? "0.00")} recorded` : "not recorded"}</p><StatusTag label={account.opening_balance_recorded ? "Opening set" : "Needs opening balance"} type={account.opening_balance_recorded ? "green" : "warm-gray"} /></article>)}</section>
      {accounts.some((account) => account.account_type === "bank") ? null : <InlineNotification kind="warning" lowContrast hideCloseButton title="No bank account configured" subtitle="Add a bank account in Payment Accounts before recording UPI or bank transfers." />}
      <FormSection title="Internal transfer"><TransferForm accounts={accounts} postingEnabled={readiness?.phase5_enabled === true} /></FormSection>
      <FormSection title="Reconcile an account"><ReconciliationForm accounts={accounts} /></FormSection>
      <FormSection title="Reconciliation history">{reconciliationResult.count ? <>
        <ResponsiveDataTable label="Account reconciliation history" headers={["Reconciliation ID", "Date", "Account", "System balance", "Actual balance", "Difference", "Notes"]} rows={reconciliationRows} monetaryColumns={[3, 4, 5]} />
        {reconciliationResult.count > pageSize ? <QueryPagination page={page} pageSize={pageSize} totalItems={reconciliationResult.count} query={{ page: String(page), ...(query.tab ? { tab: query.tab } : {}) }} /> : null}
      </> : <p>No account reconciliations recorded.</p>}</FormSection>
      <div className="finance-inline-note">{query.tab === "transfer" ? "Transfer form is ready above." : "Opening balances are recorded once through Payment Accounts and cannot be duplicated."}</div>
    </>}
  </div></PageContainer>;
}
