import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";
import { formatDate, formatINR } from "@/lib/format/india";
import { requireOwner } from "@/lib/auth/owner";

export default async function BillsPage() {
  const { supabase, user } = await requireOwner();
  const [attachmentResult, missingResult, lifecycleResult] = await Promise.all([
    supabase.from("expense_attachments").select("id,expense_id,original_name,mime_type,byte_size,revision,uploaded_at,expenses(expense_code,supplier_name_snapshot,amount,purchase_date,incurred_date)").order("uploaded_at", { ascending: false }).limit(2000),
    supabase.from("expenses").select("id,expense_code,supplier_name_snapshot,amount,purchase_date,incurred_date,bill_missing_reason").eq("status", "incurred").neq("bill_missing_reason", "").order("incurred_date", { ascending: false }).limit(2000),
    supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "bill_attachment").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]),
  ]);
  const hiddenAttachmentIds = new Set((lifecycleResult.data ?? []).map((record) => record.entity_id));
  const rows: ResponsiveTableRow[] = (attachmentResult.data ?? []).filter((attachment) => !hiddenAttachmentIds.has(attachment.id)).map((attachment) => {
    const expense = Array.isArray(attachment.expenses) ? attachment.expenses[0] : attachment.expenses;
    return {
      id: attachment.id,
      searchText: `${attachment.original_name} ${attachment.mime_type} ${expense?.expense_code ?? ""} ${expense?.supplier_name_snapshot ?? ""}`,
      cells: [
        <Link key={attachment.id} href={`/api/expense-bills/${attachment.id}`} target="_blank" rel="noreferrer">{attachment.original_name}</Link>,
        <Link key={`${attachment.id}-expense`} href={`/finance/expenses/${attachment.expense_id}`}>{expense?.expense_code ?? "Expense"}</Link>,
        expense?.supplier_name_snapshot || "Small purchase",
        attachment.mime_type,
        `${Math.ceil(attachment.byte_size / 1024)} KB`,
        `Revision ${attachment.revision}`,
        expense ? formatDate(expense.purchase_date ?? expense.incurred_date) : "—",
        expense ? formatINR(expense.amount) : "—",
        <RecordActionsMenu key={`${attachment.id}-actions`} entityType="bill_attachment" entityId={attachment.id} label="bill attachment" userEmail={user.email ?? undefined} />,
      ],
    };
  });
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Bills" current="Bills" description="Private purchase bill files and expense records with a missing-bill reason." />
    {attachmentResult.error || missingResult.error || lifecycleResult.error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Bill records unavailable" subtitle="Verify private Storage configuration and owner policies." /> : null}
    <section className="finance-section"><div className="finance-section__heading"><h2>Private attachments</h2></div>{rows.length ? <ResponsiveDataTable label="Private expense bills" headers={["Bill file", "Expense", "Supplier", "Type", "Size", "Revision", "Purchase date", "Expense amount", "Record actions"]} rows={rows} searchable pageSize={20} monetaryColumns={[7]} priorityColumns={[0, 1, 8]} recordType="bill_attachment" bulkActions={["remove"]} userEmail={user.email ?? undefined} /> : <div className="empty-state"><h3>No active bill attachments</h3><p>Removed or archived bills remain in the Recycle Bin with their expense history.</p></div>}</section>
    <section className="finance-section"><div className="finance-section__heading"><h2>Missing bills</h2><StatusTag label={`${missingResult.data?.length ?? 0} record(s)`} type="warm-gray" /></div>{missingResult.data?.length ? <ul className="finance-due-list">{missingResult.data.map((expense) => <li key={expense.id}><Link href={`/finance/expenses/${expense.id}`}>{expense.expense_code} · {expense.supplier_name_snapshot || "Small purchase"}</Link><span>{formatDate(expense.purchase_date ?? expense.incurred_date)}</span><strong>{formatINR(expense.amount)}</strong><span>{expense.bill_missing_reason}</span></li>)}</ul> : <p>No missing-bill reasons recorded.</p>}</section>
  </div></PageContainer>;
}
