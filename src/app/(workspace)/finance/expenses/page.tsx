import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { QueryPagination } from "@/components/query-pagination";
import { formatDate, formatINR } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";
import { requireOwner } from "@/lib/auth/owner";
import { headers } from "next/headers";
import { recordServerPerformance, startServerTimer } from "@/lib/performance/supabase-fetch";

type Expense = {
  id: string; expense_code: string; supplier_id: string | null; supplier_name_snapshot: string;
  category: string; description: string; incurred_date: string; purchase_date: string | null;
  amount: string; status: string; expense_classification: string; due_date: string | null;
  bill_missing_reason: string | null; source_type: string;
};
type Movement = { id: string; expense_id: string | null; movement_type: string; amount: string; original_transaction_id: string | null };

const pageSize = 25;
const cleanSearch = (value: string | undefined) => (value ?? "").replace(/[^\p{L}\p{N} -]/gu, " ").trim().replace(/\s+/g, " ").slice(0, 80);
const positivePage = (value: string | undefined) => {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 10000) : 1;
};

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const routeStartedAt = startServerTimer();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  const params = await searchParams;
  const query = cleanSearch(params.q);
  const page = positivePage(params.page);
  const { supabase, user } = await requireOwner();

  let expenseQuery = supabase.from("expenses")
    .select("id,expense_code,supplier_id,supplier_name_snapshot,category,description,incurred_date,purchase_date,amount,status,expense_classification,due_date,bill_missing_reason,source_type", { count: "exact" })
    .eq("status", "incurred").order("incurred_date", { ascending: false }).order("id", { ascending: false });
  if (query) expenseQuery = expenseQuery.or(`expense_code.ilike.%${query}%,supplier_name_snapshot.ilike.%${query}%,description.ilike.%${query}%,category.ilike.%${query}%`);
  const expenseResult = await expenseQuery.range((page - 1) * pageSize, page * pageSize - 1);
  const lifecycleResult = await supabase.from("record_lifecycle").select("entity_id").in("entity_type", ["expense", "purchase_record"]).in("current_state", ["archived", "recycle_bin", "permanently_deleted"]);
  const hiddenExpenseIds = new Set((lifecycleResult.data ?? []).map((record) => record.entity_id));
  const expenses = ((expenseResult.data ?? []) as Expense[]).filter((expense) => !hiddenExpenseIds.has(expense.id));
  let databaseRequests = 1;
  const expenseIds = expenses.map((expense) => expense.id);

  // Read payment history only for the visible expenses. The list remains exact,
  // including reversal entries, without scanning unrelated ledger history.
  const movements: Movement[] = [];
  let movementError = false;
  if (expenseIds.length) {
    for (let from = 0; ; from += 1000) {
      databaseRequests += 1;
      const { data, error } = await supabase.from("money_movements")
        .select("id,expense_id,movement_type,amount,original_transaction_id")
        .in("expense_id", expenseIds).order("id", { ascending: true }).range(from, from + 999);
      if (error) { movementError = true; break; }
      const batch = (data ?? []) as Movement[];
      movements.push(...batch);
      if (batch.length < 1000) break;
    }
  }
  const originalIds = [...new Set(movements.filter((movement) => movement.movement_type === "reversal" && movement.original_transaction_id).map((movement) => movement.original_transaction_id!))];
  const originals = originalIds.length
    ? await supabase.from("money_movements").select("id,movement_type").in("id", originalIds)
    : { data: [], error: null };
  if (originalIds.length) databaseRequests += 1;
  const originalTypeById = new Map((originals.data ?? []).map((movement) => [movement.id, movement.movement_type]));
  const paidByExpense = new Map<string, Decimal>();
  for (const movement of movements) {
    if (!movement.expense_id) continue;
    let delta = new Decimal(0);
    if (["supplier_payment", "staff_salary_payment"].includes(movement.movement_type)) delta = new Decimal(movement.amount);
    else if (movement.movement_type === "reversal" && ["supplier_payment", "staff_salary_payment"].includes(originalTypeById.get(movement.original_transaction_id ?? "") ?? "")) delta = new Decimal(movement.amount).negated();
    if (!delta.isZero()) paidByExpense.set(movement.expense_id, (paidByExpense.get(movement.expense_id) ?? new Decimal(0)).plus(delta));
  }

  const total = expenseResult.count ?? 0;
  const rows: ResponsiveTableRow[] = expenses.map((expense) => {
    const paid = paidByExpense.get(expense.id) ?? new Decimal(0);
    const due = Decimal.max(new Decimal(expense.amount).minus(paid), 0);
    const status = due.isZero() ? "Paid" : paid.isZero() ? "Unpaid" : "Partial";
    return { id: expense.id, cells: [
      <Link key={expense.id} href={`/finance/expenses/${expense.id}`}>{expense.expense_code}</Link>,
      formatDate(expense.purchase_date ?? expense.incurred_date),
      expense.supplier_name_snapshot || "Small purchase",
      expense.description || expense.category,
      formatINR(expense.amount),
      formatINR(paid.toFixed(2)),
      formatINR(due.toFixed(2)),
      <StatusTag key={`${expense.id}-status`} label={status} type={status === "Paid" ? "green" : status === "Partial" ? "blue" : "warm-gray"} />,
      expense.bill_missing_reason ? <StatusTag key={`${expense.id}-bill`} label="Missing bill" type="red" /> : <StatusTag key={`${expense.id}-bill`} label={expense.expense_classification.replaceAll("_", " ")} />,
      <RecordActionsMenu key={`${expense.id}-record-actions`} entityType="expense" entityId={expense.id} label="expense" viewHref={`/finance/expenses/${expense.id}`} userEmail={user.email ?? undefined} />,
    ] };
  });
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const unavailable = Boolean(expenseResult.error || movementError || originals.error);
  recordServerPerformance("finance.expenses.route", routeStartedAt, { database_requests: databaseRequests, returned_rows: expenses.length }, correlationId);

  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title="Expenses" current="Expenses" description="Purchase amounts are recorded once; payments settle the payable and never create another expense." actions={<Link href="/finance/expenses/new" className="cds--btn cds--btn--primary">Add expense</Link>} />
    <form className="search-toolbar" method="get" role="search">
      <div className="filter-field"><label className="cds--label" htmlFor="expense-search">Search expenses</label>
      <input className="cds--text-input" id="expense-search" name="q" defaultValue={query} placeholder="Code, supplier, description or category" maxLength={80} /></div>
      <button className="cds--btn cds--btn--secondary" type="submit">Search</button>
      {query ? <Link className="cds--btn cds--btn--tertiary" href="/finance/expenses">Clear</Link> : null}
    </form>
    {unavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Expense records unavailable" subtitle="Verify the Phase 5 migration, hosted object inventory and owner read policies." /> : total ? <>
      <p aria-live="polite">{total} incurred expense{total === 1 ? "" : "s"}{query ? ` matching “${query}”` : ""}</p>
      <ResponsiveDataTable label="Expenses" headers={["Expense ID", "Purchase date", "Supplier", "Description", "Total", "Paid", "Due", "Status", "Bill / allocation", "Record actions"]} rows={rows} priorityColumns={[0, 2, 9]} monetaryColumns={[4, 5, 6]} recordType="expense" bulkActions={["archive", "remove"]} userEmail={user.email ?? undefined} />
      {maxPage > 1 ? <QueryPagination page={page} pageSize={pageSize} totalItems={total} query={{ q: query, page: String(page) }} /> : null}
    </> : <div className="empty-state"><h2>{query ? "No matching expenses" : "No expenses recorded"}</h2><p>{query ? "Try a different code, supplier or description." : "Supplier purchases and Phase 4 wage costs will appear here once authorized records exist."}</p><Link href="/finance/expenses/new" className="cds--btn cds--btn--primary">Add expense</Link></div>}
  </div></PageContainer>;
}
