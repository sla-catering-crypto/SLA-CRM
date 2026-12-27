import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { FormSection, PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { SupplierPaymentForm } from "@/features/finance/supplier-payment-form";
import { SupplierStatusControl } from "@/features/finance/supplier-status-control";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";

export default async function SupplierDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { supabase } = await requireOwner();
  const [supplierResult, expenseResult, accountResult, readinessResult] = await Promise.all([
    supabase.from("suppliers").select("id,supplier_code,shop_name,contact_person,mobile_number,alternate_mobile,address,category,notes,active,created_at").eq("id", id).maybeSingle(),
    supabase.from("expenses").select("id,expense_code,category,amount,incurred_date,purchase_date,due_date,description,bill_number,supplier_name_snapshot,expense_classification").eq("supplier_id", id).eq("source_type", "supplier_purchase").eq("status", "incurred").order("incurred_date", { ascending: false }),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_finance_readiness"),
  ]);
  const supplier = supplierResult.data;
  if (supplierResult.error || !supplier) return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Supplier unavailable" current="Suppliers" /><InlineNotification kind="error" lowContrast hideCloseButton title="Supplier could not be loaded" subtitle="Check the supplier ID, hosted migration and owner access." /></div></PageContainer>;
  const expenses = expenseResult.data ?? [];
  const ids = expenses.map((expense) => expense.id);
  const movementResult = ids.length ? await supabase.from("money_movements").select("id,expense_id,movement_type,amount,original_transaction_id,transaction_date,payment_method,reference_number").in("expense_id", ids) : { data: [], error: null };
  const movements = movementResult.data ?? [];
  const byId = new Map(movements.map((movement) => [movement.id, movement]));
  const paidFor = (expenseId: string) => movements.filter((movement) => movement.expense_id === expenseId).reduce((sum, movement) => {
    if (movement.movement_type === "supplier_payment") return sum.plus(movement.amount);
    if (movement.movement_type === "reversal" && byId.get(movement.original_transaction_id ?? "")?.movement_type === "supplier_payment") return sum.minus(movement.amount);
    return sum;
  }, new Decimal(0));
  const total = expenses.reduce((sum, expense) => sum.plus(expense.amount), new Decimal(0));
  const paid = expenses.reduce((sum, expense) => sum.plus(paidFor(expense.id)), new Decimal(0));
  const due = Decimal.max(total.minus(paid), 0);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsedAccounts?.success ? parsedAccounts.data.accounts : [];
  const upiAccounts = parsedAccounts?.success ? parsedAccounts.data.upi_accounts : [];
  const readiness = readinessResult.data as Record<string, unknown> | null;
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title={supplier.shop_name} current="Suppliers" description={`${supplier.supplier_code} · ${supplier.category.replaceAll("_", " ")}`} actions={<><SupplierStatusControl supplierId={supplier.id} active={supplier.active} /><Link href="/finance/suppliers" className="cds--btn cds--btn--tertiary">All suppliers</Link></>} />
    {(expenseResult.error || movementResult.error) ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Some supplier history is unavailable" subtitle="Verify expense and movement owner read policies before relying on balances." /> : null}
    <section className="summary-grid"><SummaryTile label="Total purchases">{formatINR(total.toFixed(2))}</SummaryTile><SummaryTile label="Payments">{formatINR(paid.toFixed(2))}</SummaryTile><SummaryTile label="Outstanding balance">{formatINR(due.toFixed(2))}</SummaryTile><SummaryTile label="Bills due">{expenses.filter((expense) => expense.due_date).length}</SummaryTile></section>
    <FormSection title="Supplier details"><dl className="finance-details-grid"><div><dt>Contact person</dt><dd>{supplier.contact_person || "—"}</dd></div><div><dt>Mobile</dt><dd>{supplier.mobile_number || "—"}</dd></div><div><dt>Alternate mobile</dt><dd>{supplier.alternate_mobile || "—"}</dd></div><div><dt>Address</dt><dd>{supplier.address || "—"}</dd></div><div className="finance-details-grid__wide"><dt>Notes</dt><dd>{supplier.notes || "—"}</dd></div></dl></FormSection>
    <FormSection title="Purchases and outstanding bills">{expenses.length ? <div className="finance-purchase-list">{expenses.map((expense) => {
      const paidAmount = paidFor(expense.id); const remaining = Decimal.max(new Decimal(expense.amount).minus(paidAmount), 0);
      return <article className="finance-purchase-card" key={expense.id}><header><Link href={`/finance/expenses/${expense.id}`}>{expense.expense_code}</Link><span>{formatDate(expense.purchase_date ?? expense.incurred_date)}</span></header>
        <p>{expense.description || expense.category} · bill {expense.bill_number || "not numbered"}</p><strong>Total {formatINR(expense.amount)} · Paid {formatINR(paidAmount.toFixed(2))} · Due {formatINR(remaining.toFixed(2))}</strong>
        {expense.due_date ? <p>Due date: {formatDate(expense.due_date)}</p> : null}{remaining.gt(0) ? <SupplierPaymentForm expenseId={expense.id} expenseCode={expense.expense_code} due={remaining.toFixed(2)} accounts={accounts} upiAccounts={upiAccounts} postingEnabled={readiness?.phase5_enabled === true} /> : null}
      </article>;
    })}</div> : <p>No purchases linked to this supplier.</p>}</FormSection>
    <FormSection title="Payment history">{movements.length ? <ul className="finance-movement-list">{movements.map((movement) => <li key={movement.id}><Link href={`/finance/transactions/${movement.id}`}>{movement.movement_type.replaceAll("_", " ")} · {formatDate(movement.transaction_date)}</Link><strong>{formatINR(movement.amount)}</strong><span>{movement.payment_method} {movement.reference_number}</span></li>)}</ul> : <p>No supplier payments recorded.</p>}</FormSection>
    <FormSection title="Attached bills">{expenses.length ? <ul className="finance-movement-list">{expenses.map((expense) => <li key={expense.id}><Link href={`/finance/expenses/${expense.id}`}>{expense.expense_code}</Link><span>{expense.bill_number || "No bill number"}</span></li>)}</ul> : <p>Bill attachments are linked from expense records.</p>}</FormSection>
  </div></PageContainer>;
}
