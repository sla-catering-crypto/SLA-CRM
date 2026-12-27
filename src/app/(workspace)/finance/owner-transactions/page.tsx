import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { OwnerMovementForm } from "@/features/finance/movement-forms";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import Decimal from "decimal.js";

export default async function OwnerTransactionsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const query = await searchParams; const initialKind = query.kind === "withdrawal" ? "withdrawal" : "contribution";
  const { supabase } = await requireOwner();
  const [accountResult, movementResult, readinessResult] = await Promise.all([
    supabase.rpc("get_payment_accounts"),
    supabase.from("money_movements").select("id,transaction_code,movement_type,amount,account_id,payment_method,transaction_date,reference_number,notes,original_transaction_id").in("movement_type", ["owner_contribution", "owner_withdrawal", "reversal"]).order("transaction_date", { ascending: false }).limit(2000),
    supabase.rpc("get_finance_readiness"),
  ]);
  const parsed = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsed?.success ? parsed.data.accounts : [];
  const upiAccounts = parsed?.success ? parsed.data.upi_accounts : [];
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const moves = movementResult.data ?? []; const byId = new Map(moves.map((move) => [move.id, move]));
  const contributions = moves.reduce((sum, move) => move.movement_type === "owner_contribution" ? sum.plus(move.amount) : move.movement_type === "reversal" && byId.get(move.original_transaction_id ?? "")?.movement_type === "owner_contribution" ? sum.minus(move.amount) : sum, new Decimal(0));
  const withdrawals = moves.reduce((sum, move) => move.movement_type === "owner_withdrawal" ? sum.plus(move.amount) : move.movement_type === "reversal" && byId.get(move.original_transaction_id ?? "")?.movement_type === "owner_withdrawal" ? sum.minus(move.amount) : sum, new Decimal(0));
  const rows: ResponsiveTableRow[] = moves.map((move) => ({ id: move.id, cells: [move.transaction_code, formatDate(move.transaction_date), move.movement_type.replaceAll("_", " "), formatINR(move.amount), accounts.find((account) => account.id === move.account_id)?.account_name ?? "Account unavailable", move.payment_method, move.reference_number || "—", move.original_transaction_id ? "Reversal" : "Posted"] }));
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Owner transactions" current="Owner Transactions" description="Owner contributions and withdrawals affect account funds only, never business revenue or operating expenses." />
    <section className="summary-grid"><SummaryTile label="Owner contributions">{formatINR(contributions.toFixed(2))}</SummaryTile><SummaryTile label="Owner withdrawals">{formatINR(withdrawals.toFixed(2))}</SummaryTile><SummaryTile label="Net owner cash contribution">{formatINR(contributions.minus(withdrawals).toFixed(2))}</SummaryTile></section>
    <section className="form-section"><div className="form-section__heading"><h2>Record owner movement</h2><p>The active Super Admin session and database gate are checked for every request.</p></div>{accountResult.error || !parsed?.success ? <p>Accounts are unavailable. Verify Phase 3.13 account setup.</p> : <OwnerMovementForm accounts={accounts} upiAccounts={upiAccounts} initialKind={initialKind} postingEnabled={readiness?.phase5_enabled === true} />}</section>
    <section className="finance-section"><div className="finance-section__heading"><h2>History</h2></div>{movementResult.error ? <p>Owner transaction history is unavailable.</p> : rows.length ? <ResponsiveDataTable label="Owner transaction history" headers={["Transaction ID", "Date", "Type", "Amount", "Account", "Method", "Reference", "Status"]} rows={rows} pageSize={20} searchable monetaryColumns={[3]} /> : <p>No owner transactions recorded.</p>}</section>
  </div></PageContainer>;
}
