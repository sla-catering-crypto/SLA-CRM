import Link from "next/link";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { formatDate, formatINR } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export type BudgetHistoryRow = { id: string; budget_year: number; budget_month: number; total_amount: string | number; status: string; revision: number; updated_at: string };
export function BudgetHistoryTable({ rows, userEmail }: { rows: BudgetHistoryRow[]; userEmail?: string }) {
  return <ResponsiveDataTable label="Budget history" headers={["Period", "Plan", "Status", "Revision", "Last changed", "Actions", "Record actions"]}
    priorityColumns={[0, 1, 2, 6]} monetaryColumns={[1]} pageSize={20}
    rows={rows.map((row) => ({ id: row.id, cells: [`${String(row.budget_month).padStart(2, "0")}-${row.budget_year}`, formatINR(String(row.total_amount)), row.status, row.revision, formatDate(row.updated_at), <span className="user-directory-actions" key={row.id}><Link href={`/budgets/${row.id}`}>Open budget</Link><Link href={`/budgets/new?copy=${row.id}`}>Copy budget</Link></span>, row.status === "draft" ? <RecordActionsMenu key={`${row.id}-record-actions`} entityType="budget_draft" entityId={row.id} label="budget draft" viewHref={`/budgets/${row.id}`} userEmail={userEmail} /> : "Retained"] }))} />;
}
