import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, FormSection } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDateTime } from "@/lib/format/india";
import { CloseFinancialPeriodForm, ReopenFinancialPeriodForm } from "@/features/finance/period-controls";
import { defaultClosingMonth } from "@/features/finance/period-model";

type ClosureRow = { id: string; period_start: string; revision: number; event_type: "closed" | "reopened"; reason: string; created_at: string };

export default async function FinancialPeriodsPage() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.from("financial_period_closures")
    .select("id,period_start,revision,event_type,reason,created_at")
    .order("period_start", { ascending: false }).order("revision", { ascending: false }).limit(500);
  const events = (data ?? []) as ClosureRow[];
  const latest = new Map<string, ClosureRow>();
  for (const row of events) if (!latest.has(row.period_start)) latest.set(row.period_start, row);
  const history: ResponsiveTableRow[] = events.map((row) => ({
    id: row.id,
    cells: [row.period_start.slice(0, 7), row.event_type === "closed" ? "Closed" : "Reopened", String(row.revision), formatDateTime(row.created_at), row.reason || "Reviewed and reconciled"],
  }));
  return <PageContainer className="finance-page"><div className="content-column">
    <PageHeader title="Financial periods" current="Financial periods" description="Close a reconciled prior month or reopen it with an audited reason." />
    {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Phase 10 period controls are not installed" subtitle="Review supabase/manual/preflight_phase10.sql. Run the Phase 10 installation only after every prerequisite and object-shape check passes." /> : <>
      <FormSection title="Close a prior month" description="Closing appends an immutable event and blocks later changes dated in that month.">
        <CloseFinancialPeriodForm defaultMonth={defaultClosingMonth()} requestKey={crypto.randomUUID()} />
      </FormSection>
      {latest.size ? <FormSection title="Current period locks" description="Reopening requires Super Admin MFA and preserves the closure event in history.">
        <div className="period-reopen-list">{[...latest.values()].filter((row) => row.event_type === "closed").map((row) => <section key={row.period_start} className="period-reopen-card">
          <h3>{row.period_start.slice(0, 7)} · Closed</h3><p>Closure revision {row.revision} · {formatDateTime(row.created_at)}</p>
          <ReopenFinancialPeriodForm periodStart={row.period_start} requestKey={crypto.randomUUID()} />
        </section>)}</div>
      </FormSection> : <p className="empty-state">No financial periods have been closed.</p>}
      <ResponsiveDataTable label="Financial period history" headers={["Month", "Event", "Revision", "Recorded", "Reason"]} rows={history} searchable pageSize={10} />
    </>}
  </div></PageContainer>;
}
