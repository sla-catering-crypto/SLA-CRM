import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { formatDate, formatINR } from "@/lib/format/india";
import { requireOwner } from "@/lib/auth/owner";

export default async function BillsPage() {
  const { supabase } = await requireOwner();
  const [attachmentResult, missingResult] = await Promise.all([
    supabase.from("expense_attachments").select("id,expense_id,original_name,mime_type,byte_size,revision,uploaded_at,expenses(expense_code,supplier_name_snapshot,amount,purchase_date,incurred_date)").order("uploaded_at", { ascending: false }).limit(2000),
    supabase.from("expenses").select("id,expense_code,supplier_name_snapshot,amount,purchase_date,incurred_date,bill_missing_reason").eq("status", "incurred").neq("bill_missing_reason", "").order("incurred_date", { ascending: false }).limit(2000),
  ]);
  const rows: ResponsiveTableRow[] = (attachmentResult.data ?? []).map((attachment) => {
    const expense = Array.isArray(attachment.expenses) ? attachment.expenses[0] : attachment.expenses;
    return { id: attachment.id, searchText: `${attachment.original_name} ${attachment.mime_type} ${expense?.expense_code ?? ""} ${expense?.supplier_name_snapshot ?? ""}`,
      cells: [<Link key={attachment.id} href={`/api/expense-bills/${attachment.id}`} target="_blank" rel="noreferrer">{attachment.original_name}</Link>, <Link key={`${attachment.id}-expense`} href={`/finance/expenses/${attachment.expense_id}`}>{expense?.expense_code ?? "Expense"}</Link>, expense?.supplier_name_snapshot || "Small purchase", attachment.mime_type, `${Math.ceil(attachment.byte_size / 1024)} KB`, `Revision ${attachment.revision}`, expense ? formatDate(expense.purchase_date ?? expense.incurred_date) : "—", expense ? formatINR(expense.amount) : "—"] };
  });
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Bills" current="Bills" description="Private purchase bill files and expense records with a missing-bill reason." />
    {attachmentResult.error || missingResult.error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Bill records unavailable" subtitle="Verify private Storage configuration and owner policies." /> : null}
    <section className="finance-section"><div className="finance-section__heading"><h2>Private attachments</h2></div>{rows.length ? <ResponsiveDataTable label="Private expense bills" headers={["Bill file", "Expense", "Supplier", "Type", "Size", "Revision", "Purchase date", "Expense amount"]} rows={rows} searchable pageSize={20} monetaryColumns={[7]} /> : <div className="empty-state"><h3>No bill attachments</h3><p>Upload a bill when recording an expense.</p></div>}</section>
    <section className="finance-section"><div className="finance-section__heading"><h2>Missing bills</h2><StatusTag label={`${missingResult.data?.length ?? 0} record(s)`} type="warm-gray" /></div>{missingResult.data?.length ? <ul className="finance-due-list">{missingResult.data.map((expense) => <li key={expense.id}><Link href={`/finance/expenses/${expense.id}`}>{expense.expense_code} · {expense.supplier_name_snapshot || "Small purchase"}</Link><span>{formatDate(expense.purchase_date ?? expense.incurred_date)}</span><strong>{formatINR(expense.amount)}</strong><span>{expense.bill_missing_reason}</span></li>)}</ul> : <p>No missing-bill reasons recorded.</p>}</section>
  </div></PageContainer>;
}
