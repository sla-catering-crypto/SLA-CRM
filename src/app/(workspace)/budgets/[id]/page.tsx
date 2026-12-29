import Link from "next/link";
import { Button, InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { BudgetSummaryPanel, type BudgetSummary } from "@/features/budgets/budget-summary";
import { approveBudgetAction } from "@/features/budgets/actions";
import { requireOwner } from "@/lib/auth/owner";
import { formatINR } from "@/lib/format/india";

type Params = Promise<{ id: string }>;
type Search = Promise<{ error?: string }>;
type BudgetSnapshot = { total_amount?: string; status?: string; allocations?: Array<{ category_id: string; amount: string }> };

export default async function BudgetDetailPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { supabase } = await requireOwner();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const { data: budget, error } = await supabase.from("monthly_budgets").select("id,budget_year,budget_month,total_amount,notes,status,revision,created_at,updated_at,approved_at").eq("id", id).maybeSingle();
  if (error || !budget) return <PageContainer><ContentColumn><PageHeader title="Budget unavailable" current="Budget details" description="The budget could not be loaded." /><InlineNotification kind="warning" lowContrast hideCloseButton title="Budget details are unavailable" subtitle="Check that Phase 8 migration 017 is installed and the budget ID is valid." /></ContentColumn></PageContainer>;
  const [summaryResult, revisionResult] = await Promise.all([
    supabase.rpc("get_monthly_budget_summary", { p_year: budget.budget_year, p_month: budget.budget_month }),
    supabase.from("budget_revisions").select("id,revision,reason,created_at,snapshot").eq("budget_id", id).order("revision", { ascending: false }),
  ]);
  const summary = summaryResult.data as BudgetSummary | null;
  return <PageContainer><ContentColumn>
    <PageHeader title={`Budget ${String(budget.budget_month).padStart(2, "0")}-${budget.budget_year}`} current="Budget details" description={`${budget.status === "approved" ? "Approved" : "Draft"} - Revision ${budget.revision}`} actions={<><Link className="cds--btn cds--btn--tertiary" href={`/budgets/new?edit=${id}`}>Edit or revise</Link><Link className="cds--btn cds--btn--tertiary" href={`/budgets/new?copy=${id}`}>Copy as new draft</Link></>} />
    {search.error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Budget was not approved" subtitle={search.error} /> : null}
    {summary ? <BudgetSummaryPanel summary={summary} /> : <InlineNotification kind="warning" lowContrast hideCloseButton title="Budget summary unavailable" subtitle={summaryResult.error?.message ?? "The summary RPC returned no data."} />}
    <section className="budget-revision-section"><h2>Approval</h2><p>Creating a budget or revision does not post a transaction. Only the active Super Admin can approve budget configuration.</p>
      {budget.status === "draft" ? <form action={approveBudgetAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="revision" value={budget.revision} /><Button type="submit">Approve revision {budget.revision}</Button></form> : <p>Approved {budget.approved_at ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(budget.approved_at)) : ""}.</p>}
    </section>
    <section className="budget-revision-section"><h2>Revision history</h2>{revisionResult.error ? <p>Revision history is unavailable.</p> : !revisionResult.data?.length ? <p>No previous revision snapshots.</p> : <ol>{revisionResult.data.map((row) => {
      const snapshot = row.snapshot as BudgetSnapshot;
      return <li key={row.id}><h3>Revision {row.revision} - {snapshot.status ?? "draft"}</h3><p>{row.reason} - {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(row.created_at))}</p><p>Plan: {snapshot.total_amount ? formatINR(snapshot.total_amount) : "Unavailable"} - {snapshot.allocations?.length ?? 0} category allocations</p></li>;
    })}</ol>}</section>
  </ContentColumn></PageContainer>;
}
