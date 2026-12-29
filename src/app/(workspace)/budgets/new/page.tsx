import { InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { BudgetEditor } from "@/features/budgets/budget-editor";
import { requireOwner } from "@/lib/auth/owner";

type Search = Promise<{ copy?: string; edit?: string }>;
function currentPeriod() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return { year: Number(parts.find((part) => part.type === "year")?.value), month: Number(parts.find((part) => part.type === "month")?.value) };
}

export default async function NewBudgetPage({ searchParams }: { searchParams: Search }) {
  const { supabase } = await requireOwner();
  const query = await searchParams;
  const current = currentPeriod();
  const { data: categories, error: categoryError } = await supabase.from("expense_categories").select("id,label,cost_group").eq("active", true).order("display_order");
  let source: { id: string; budget_year: number; budget_month: number; total_amount: string; notes: string; revision: number; status: string } | null = null;
  let allocations: Array<{ category_id: string; allocated_amount: string }> = [];
  const editId = query.edit;
  const sourceId = editId ?? query.copy;
  if (sourceId) {
    const { data } = await supabase.from("monthly_budgets").select("id,budget_year,budget_month,total_amount,notes,revision,status").eq("id", sourceId).maybeSingle();
    source = data;
    if (source) {
      const existing = await supabase.from("budget_allocations").select("category_id,allocated_amount").eq("budget_id", source.id);
      allocations = existing.data ?? [];
    }
  }
  const editing = Boolean(editId && source);
  return <PageContainer><ContentColumn>
    <PageHeader title={editing ? "Revise monthly budget" : "New monthly budget"} current={editing ? "Budget revision" : "New budget"} description="Set an operating spending plan by category. Saving creates a draft; approval is a separate owner action." />
    {categoryError ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Budget setup is unavailable" subtitle="Phase 8 database migration 017 has not been installed and verified." /> : sourceId && !source ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Source budget is unavailable" subtitle="The selected budget could not be read. Refresh and check owner access." /> : <>
      {query.copy ? <InlineNotification kind="info" lowContrast hideCloseButton title="Copied as a draft" subtitle="The new budget starts unapproved. Select the target month and adjust allocations before saving." /> : null}
      {source?.status === "approved" && editing ? <InlineNotification kind="info" lowContrast hideCloseButton title="Revision requires approval" subtitle="Saving changes creates a new draft revision. The previous approved configuration is retained in revision history." /> : null}
      <BudgetEditor year={current.year} month={current.month} total={source?.total_amount ?? "0.00"} notes={source?.notes ?? ""} categories={categories ?? []} allocations={allocations} id={editing ? source?.id : undefined} revision={editing ? source?.revision : undefined} />
    </>}
  </ContentColumn></PageContainer>;
}
