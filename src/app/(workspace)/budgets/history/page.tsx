import { BudgetHistoryTable } from "@/features/budgets/history-table";
import { InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { requireOwner } from "@/lib/auth/owner";


export default async function BudgetHistoryPage() {
  const { supabase, user } = await requireOwner();
  const [{ data, error }, lifecycle] = await Promise.all([
    supabase.from("monthly_budgets").select("id,budget_year,budget_month,total_amount,status,revision,updated_at").order("budget_year", { ascending: false }).order("budget_month", { ascending: false }),
    supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "budget_draft").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]),
  ]);
  const hidden = new Set((lifecycle.data ?? []).map((record) => record.entity_id));
  const visible = (data ?? []).filter((record) => !hidden.has(record.id));
  return <PageContainer><ContentColumn><PageHeader title="Budget history" current="Budget history" description="Previous monthly plans and revisions remain available for comparison." />
    {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Budget history unavailable" subtitle="Install and verify Phase 8 migration 017." /> : !visible.length ? <p>No monthly budgets have been created.</p> : <BudgetHistoryTable rows={visible} userEmail={user.email ?? undefined} />}
  </ContentColumn></PageContainer>;
}
