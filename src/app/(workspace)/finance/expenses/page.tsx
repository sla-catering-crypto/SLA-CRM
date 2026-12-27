import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { formatDate, formatINR } from "@/lib/format/india";
import { requireOwner } from "@/lib/auth/owner";

export default async function ExpensesPage() {
  const { supabase } = await requireOwner();
  const [expenseResult, movementResult] = await Promise.all([
    supabase.from("expenses").select("id,expense_code,supplier_id,supplier_name_snapshot,category,description,incurred_date,purchase_date,amount,status,expense_classification,due_date,bill_missing_reason,source_type").eq("status", "incurred").order("incurred_date", { ascending: false }).limit(2000),
    supabase.from("money_movements").select("id,expense_id,movement_type,amount,original_transaction_id").not("expense_id", "is", null).limit(5000),
  ]);
  const unavailable = Boolean(expenseResult.error || movementResult.error);
  const movements = movementResult.data ?? [];
  const byMovement = new Map(movements.map((item) => [item.id, item]));
  const rows: ResponsiveTableRow[] = (expenseResult.data ?? []).map((expense) => {
    const linked = movements.filter((movement) => movement.expense_id === expense.id);
    const paid = linked.reduce((total, movement) => {
      if (["supplier_payment", "staff_salary_payment"].includes(movement.movement_type)) return total.plus(movement.amount);
      if (movement.movement_type === "reversal" && ["supplier_payment", "staff_salary_payment"].includes(byMovement.get(movement.original_transaction_id ?? "")?.movement_type ?? "")) return total.minus(movement.amount);
      return total;
    }, new Decimal(0));
    const due = Decimal.max(new Decimal(expense.amount).minus(paid), 0);
    const status = due.isZero() ? "Paid" : paid.isZero() ? "Unpaid" : "Partial";
    return { id: expense.id, searchText: `${expense.expense_code} ${expense.supplier_name_snapshot} ${expense.description} ${expense.category} ${status}`,
      cells: [<Link key={expense.id} href={`/finance/expenses/${expense.id}`}>{expense.expense_code}</Link>, formatDate(expense.purchase_date ?? expense.incurred_date), expense.supplier_name_snapshot || "Small purchase", expense.description || expense.category, formatINR(expense.amount), formatINR(paid.toFixed(2)), formatINR(due.toFixed(2)), <StatusTag key={`${expense.id}-status`} label={status} type={status === "Paid" ? "green" : status === "Partial" ? "blue" : "warm-gray"} />, expense.bill_missing_reason ? <StatusTag key={`${expense.id}-bill`} label="Missing bill" type="red" /> : <StatusTag key={`${expense.id}-bill`} label={expense.expense_classification.replaceAll("_", " ")} />] };
  });
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title="Expenses" current="Expenses" description="Purchase amounts are recorded once; payments settle the payable and never create another expense." actions={<Link href="/finance/expenses/new" className="cds--btn cds--btn--primary">Add expense</Link>} />
    {unavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Expense records unavailable" subtitle="Verify the Phase 5 migration, hosted object inventory and owner read policies." /> : rows.length ? <ResponsiveDataTable label="Expenses" headers={["Expense ID", "Purchase date", "Supplier", "Description", "Total", "Paid", "Due", "Status", "Bill / allocation"]} rows={rows} pageSize={20} searchable priorityColumns={[0, 2]} monetaryColumns={[4, 5, 6]} /> : <div className="empty-state"><h2>No expenses recorded</h2><p>Supplier purchases and Phase 4 wage costs will appear here once authorized records exist.</p><Link href="/finance/expenses/new" className="cds--btn cds--btn--primary">Add expense</Link></div>}
  </div></PageContainer>;
}
