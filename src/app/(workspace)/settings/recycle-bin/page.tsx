import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";
import type { RecordLifecycleType } from "@/features/records/actions";

type LifecycleRow = {
  entity_type: string;
  entity_id: string;
  current_state: string;
  record_label: string;
  removed_at: string;
  removed_by: string;
  reason: string;
  dependencies: Record<string, unknown>;
  permanent_delete_eligible: boolean;
  protected_reason: string;
};

const types = ["", "customer", "booking", "outside_vanta", "meal_session", "staff_assignment", "supplier", "expense", "purchase_record", "bill_attachment", "payment_attachment", "customer_document", "document", "quotation", "budget_draft", "profile"];

export default async function RecycleBinPage({ searchParams }: { searchParams: Promise<{ type?: string; q?: string; from?: string; to?: string }> }) {
  const params = await searchParams;
  const selectedType = types.includes(params.type ?? "") ? params.type ?? "" : "";
  const query = (params.q ?? "").trim().slice(0, 120);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from ?? "") ? params.from ?? null : null;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to ?? "") ? params.to ?? null : null;
  const { supabase, user } = await requireOwner();
  const { data, error } = await supabase.rpc("get_record_lifecycle", {
    p_entity_type: selectedType || null,
    p_query: query || null,
    p_from: from,
    p_to: to,
    p_limit: 500,
  });
  const records = (data ?? []) as LifecycleRow[];
  const rows: ResponsiveTableRow[] = records.map((record) => ({
    id: `${record.entity_type}:${record.entity_id}`,
    selectionId: record.entity_id,
    searchText: `${record.entity_type} ${record.record_label} ${record.reason} ${record.removed_by}`,
    cells: [
      record.entity_type.replaceAll("_", " "),
      record.entity_id,
      record.record_label,
      formatDate(record.removed_at),
      record.removed_by,
      record.reason,
      Object.entries(record.dependencies ?? {}).filter(([, value]) => value !== 0 && value !== false && value !== null).map(([key, value]) => `${key.replaceAll("_", " ")}: ${String(value)}`).join(" · ") || "None reported",
      record.permanent_delete_eligible ? "Eligible draft" : record.protected_reason || "Retained by policy",
      <RecordActionsMenu key={`${record.entity_id}-actions`} entityType={record.entity_type as RecordLifecycleType} entityId={record.entity_id} label={record.record_label} state={record.current_state} userEmail={user.email ?? undefined} permanentDeleteEligible={record.permanent_delete_eligible} />,
    ],
  }));
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="Recycle bin" current="Recycle bin" description="Review archived and removed records, their dependencies, and safe recovery actions." />
    {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Recycle Bin records could not be loaded" subtitle="The hosted database rejected this read. Confirm the Phase 12.4 Recycle Bin repair is installed, then try again." /> : <InlineNotification kind="info" lowContrast hideCloseButton title="Financial history is preserved" subtitle="Issued documents, posted expenses, payments, wage settlements, and bill evidence are never permanently removed by the Recycle Bin." />}
    {error ? <a className="cds--btn cds--btn--secondary" href="/settings/recycle-bin">Try again</a> : null}
    <form className="recycle-bin-filters" method="get">
      <div className="filter-field"><label htmlFor="recycle-type">Record type</label><select className="cds--select-input" id="recycle-type" name="type" defaultValue={selectedType}>{types.map((type) => <option key={type || "all"} value={type}>{type ? type.replaceAll("_", " ") : "All records"}</option>)}</select></div>
      <div className="filter-field"><label htmlFor="recycle-search">Search</label><input className="cds--text-input" id="recycle-search" name="q" defaultValue={query} placeholder="Record name, reason, or actor" maxLength={120} /></div>
      <div className="filter-field"><label htmlFor="recycle-from">Removed from</label><input className="cds--text-input" id="recycle-from" name="from" type="date" defaultValue={from ?? ""} /></div>
      <div className="filter-field"><label htmlFor="recycle-to">Removed to</label><input className="cds--text-input" id="recycle-to" name="to" type="date" defaultValue={to ?? ""} /></div>
      <button className="cds--btn cds--btn--secondary" type="submit">Apply filters</button>
      <a className="cds--btn cds--btn--tertiary" href="/settings/recycle-bin">Reset</a>
    </form>
    {rows.length ? <ResponsiveDataTable label="Recycle bin records" headers={["Record type", "Record ID", "Record", "Removed date", "Removed by", "Reason", "Dependencies", "Deletion status", "Actions"]} rows={rows} searchable pageSize={20} priorityColumns={[0, 2, 8]} recordType={selectedType ? selectedType as RecordLifecycleType : undefined} bulkActions={selectedType ? ["restore", "permanent_delete"] : undefined} userEmail={user.email ?? undefined} /> : <div className="empty-state"><h2>{error ? "Recycle Bin is unavailable" : "No matching removed records"}</h2><p>{error ? "Check the hosted Phase 12.4 migration and owner access, then retry. Your saved records were not intentionally changed." : "Archived and removed records will appear here. Nothing is purged automatically."}</p></div>}
  </div></PageContainer>;
}
