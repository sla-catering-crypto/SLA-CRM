import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { FormSection, PageContainer, PageHeader, StatusTag, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { SupplierPaymentForm } from "@/features/finance/supplier-payment-form";
import { ExpenseBillManager } from "@/features/finance/expense-bill-manager";
import { ExpenseAdjustmentForm } from "@/features/finance/expense-adjustment-form";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireOwner();
  const [expenseResult, itemResult, attachmentResult, allocationResult, movementResult, readinessResult, accountResult, adjustmentResult, lifecycleResult] = await Promise.all([
    supabase.from("expenses").select("id,expense_code,booking_id,source_type,source_id,supplier_id,supplier_name_snapshot,supplier_mobile_snapshot,category,category_id,description,incurred_date,purchase_date,purchase_time,service_date,amount,status,expense_classification,bill_discount,additional_charges,delivery_charges,rounding_adjustment,due_date,bill_number,bill_missing_reason,notes").eq("id", id).maybeSingle(),
    supabase.from("expense_items").select("id,item_name,quantity,unit,unit_price,line_amount,notes").eq("expense_id", id).order("display_order"),
    supabase.from("expense_attachments").select("id,original_name,mime_type,byte_size,revision,uploaded_at,replaced_attachment_id").eq("expense_id", id).order("revision"),
    supabase.from("expense_allocations").select("id,booking_id,booking_session_id,allocation_type,allocation_basis,amount").eq("expense_id", id),
    supabase.from("money_movements").select("id,transaction_code,movement_type,amount,transaction_date,payment_method,reference_number,original_transaction_id").eq("expense_id", id).order("transaction_date", { ascending: false }),
    supabase.rpc("get_finance_readiness"), supabase.rpc("get_payment_accounts"),
    supabase.from("expense_adjustments").select("id,amount_before,amount_after,reason,changed_by,created_at").eq("expense_id", id).order("created_at", { ascending: false }),
    supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "bill_attachment").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]),
  ]);
  const expense = expenseResult.data;
  if (expenseResult.error || !expense) return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Expense unavailable" current="Expenses" /><InlineNotification kind="error" lowContrast hideCloseButton title="Expense record could not be loaded" subtitle="Check the expense ID, Phase 5 migration and owner RLS access." /></div></PageContainer>;
  const movements = movementResult.data ?? [];
  const paid = movements.reduce((sum, movement) => {
    if (["supplier_payment", "staff_salary_payment"].includes(movement.movement_type)) return sum.plus(movement.amount);
    if (movement.movement_type === "reversal") {
      const original = movements.find((item) => item.id === movement.original_transaction_id);
      if (["supplier_payment", "staff_salary_payment"].includes(original?.movement_type ?? "")) return sum.minus(movement.amount);
    }
    return sum;
  }, new Decimal(0));
  const due = Decimal.max(new Decimal(expense.amount).minus(paid), 0);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsedAccounts?.success ? parsedAccounts.data.accounts : [];
  const upiAccounts = parsedAccounts?.success ? parsedAccounts.data.upi_accounts : [];
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const hiddenAttachmentIds = new Set((lifecycleResult.data ?? []).map((row) => row.entity_id));
  const activeAttachments = (attachmentResult.data ?? []).filter((attachment) => !hiddenAttachmentIds.has(attachment.id));
  const itemRows: ResponsiveTableRow[] = (itemResult.data ?? []).map((item) => ({ id: item.id, cells: [item.item_name, `${item.quantity} ${item.unit}`, formatINR(item.unit_price), formatINR(item.line_amount), item.notes || "—"] }));
  const allocationRows: ResponsiveTableRow[] = (allocationResult.data ?? []).map((allocation) => ({ id: allocation.id, cells: [allocation.booking_session_id ?? allocation.booking_id, allocation.allocation_type.replaceAll("_", " "), formatINR(allocation.allocation_basis), formatINR(allocation.amount)] }));
  const movementRows: ResponsiveTableRow[] = movements.map((movement) => ({ id: movement.id, cells: [<Link key={movement.id} href={`/finance/transactions/${movement.id}`}>{movement.transaction_code}</Link>, formatDate(movement.transaction_date), movement.movement_type.replaceAll("_", " "), movement.payment_method, formatINR(movement.amount), movement.reference_number || "—"] }));
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title={expense.expense_code} current="Expenses" description={expense.description || expense.category} actions={<Link href="/finance/expenses" className="cds--btn cds--btn--tertiary">All expenses</Link>} />
    {readiness?.phase5_enabled !== true ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Financial posting is locked" subtitle="Payment controls are guarded by the hosted Phase 3.14 and Phase 4 acceptance gates." /> : null}
    <section className="summary-grid"><SummaryTile label="Purchase total">{formatINR(expense.amount)}</SummaryTile><SummaryTile label="Net paid">{formatINR(paid.toFixed(2))}</SummaryTile><SummaryTile label="Supplier due">{formatINR(due.toFixed(2))}</SummaryTile><SummaryTile label="Classification"><StatusTag label={expense.expense_classification.replaceAll("_", " ")} /></SummaryTile></section>
    <FormSection title="Purchase details"><dl className="finance-details-grid">
      <div><dt>Purchase date</dt><dd>{formatDate(expense.purchase_date ?? expense.incurred_date)}{expense.purchase_time ? ` · ${expense.purchase_time}` : ""}</dd></div>
      <div><dt>Supplier</dt><dd>{expense.supplier_name_snapshot || "Small purchase"}</dd></div><div><dt>Bill number</dt><dd>{expense.bill_number || "—"}</dd></div>
      <div><dt>Category</dt><dd>{expense.category.replaceAll("_", " ")}</dd></div><div><dt>Service date</dt><dd>{expense.service_date ? formatDate(expense.service_date) : "Pending or not applicable"}</dd></div>
      <div><dt>Supplier due date</dt><dd>{expense.due_date ? formatDate(expense.due_date) : "—"}</dd></div>
      <div><dt>Bill discount</dt><dd>{formatINR(expense.bill_discount)}</dd></div><div><dt>Additional charges</dt><dd>{formatINR(expense.additional_charges)}</dd></div>
      <div><dt>Delivery charges</dt><dd>{formatINR(expense.delivery_charges)}</dd></div><div><dt>Rounding adjustment</dt><dd>{formatINR(expense.rounding_adjustment)}</dd></div>
      <div className="finance-details-grid__wide"><dt>Notes</dt><dd>{expense.notes || "—"}</dd></div>
    </dl></FormSection>
    {itemRows.length ? <FormSection title="Purchase items"><ResponsiveDataTable label="Expense purchase items" headers={["Item", "Quantity", "Unit price", "Line amount", "Notes"]} rows={itemRows} monetaryColumns={[2, 3]} /></FormSection> : null}
    {allocationRows.length ? <FormSection title="Event allocations"><ResponsiveDataTable label="Expense allocations" headers={["Session", "Rule", "Session base", "Allocated cost"]} rows={allocationRows} monetaryColumns={[2, 3]} /></FormSection> : <InlineNotification kind="warning" lowContrast hideCloseButton title="Cost is pending allocation" subtitle="Direct costs stay provisional until an eligible meal session is selected and completed." />}
    <FormSection title="Bills"><ExpenseBillManager expenseId={expense.id} attachments={activeAttachments} missingReason={expense.bill_missing_reason} postingEnabled={readiness?.phase5_enabled === true} userEmail={user.email ?? undefined} /></FormSection>
    {expense.source_type === "supplier_purchase" && !due.isZero() ? <FormSection title="Record supplier settlement"><SupplierPaymentForm expenseId={expense.id} expenseCode={expense.expense_code} due={due.toFixed(2)} accounts={accounts} upiAccounts={upiAccounts} postingEnabled={readiness?.phase5_enabled === true} /></FormSection> : null}
    <FormSection title="Payment history">{movementRows.length ? <ResponsiveDataTable label="Expense payment history" headers={["Transaction ID", "Date", "Type", "Method", "Amount", "Reference"]} rows={movementRows} monetaryColumns={[4]} /> : <p>No payment has been recorded for this expense.</p>}</FormSection>
    {expense.source_type === "supplier_purchase" ? <FormSection title="Audited amount correction"><ExpenseAdjustmentForm expenseId={expense.id} amount={expense.amount} postingEnabled={readiness?.phase5_enabled === true} />{(movementResult.error || adjustmentResult.error) ? <p>Corrections or payment history may be incomplete. Verify hosted access before changing this record.</p> : null}{adjustmentResult.data?.length ? <ul className="finance-movement-list">{adjustmentResult.data.map((adjustment) => <li key={adjustment.id}><span>{formatDate(adjustment.created_at)} · {formatINR(adjustment.amount_before)} → {formatINR(adjustment.amount_after)}</span><span>{adjustment.reason}</span></li>)}</ul> : null}</FormSection> : null}
  </div></PageContainer>;
}
