import { InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { BudgetAnalysisChart, type BudgetHistoryPoint } from "@/features/budgets/budget-analysis-chart";
import { requireOwner } from "@/lib/auth/owner";

function monthRange() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(now);
  let year = Number(parts.find((item) => item.type === "year")?.value);
  let month = Number(parts.find((item) => item.type === "month")?.value);
  const periods: Array<{ year: number; month: number }> = [];
  for (let index = 0; index < 12; index += 1) {
    periods.unshift({ year, month }); month -= 1; if (month === 0) { month = 12; year -= 1; }
  }
  return periods;
}

export default async function BudgetAnalysisPage() {
  const { supabase } = await requireOwner();
  const snapshots = await Promise.all(monthRange().map(async ({ year, month }) => ({ year, month, result: await supabase.rpc("get_monthly_budget_summary", { p_year: year, p_month: month }) })));
  const failed = snapshots.some((item) => item.result.error);
  const periods = snapshots.flatMap((item): BudgetHistoryPoint[] => {
    if (!item.result.data) return [];
    const summary = item.result.data as { budget_total: string | null; incurred_total: string };
    return [{ month: `${item.year}-${String(item.month).padStart(2, "0")}`, budget: summary.budget_total, actual: summary.incurred_total }];
  });
  return <PageContainer><ContentColumn><PageHeader title="Budget analysis" current="Budget analysis" description="Compare owner-approved monthly plans with eligible incurred operating expense." />
    {failed ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Historical budget data is incomplete" subtitle="One or more monthly summaries could not be read. No missing periods are treated as zero." /> : null}
    <BudgetAnalysisChart periods={periods} />
  </ContentColumn></PageContainer>;
}
