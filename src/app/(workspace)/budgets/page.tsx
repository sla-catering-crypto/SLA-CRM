import Link from "next/link";
import { Button, InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { BudgetSummaryPanel, type BudgetSummary } from "@/features/budgets/budget-summary";
import { requireOwner } from "@/lib/auth/owner";

type Search = Promise<{ month?: string; year?: string }>;
function currentPeriod() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return { year: Number(parts.find((part) => part.type === "year")?.value), month: Number(parts.find((part) => part.type === "month")?.value) };
}

export default async function BudgetsPage({ searchParams }: { searchParams: Search }) {
  const { supabase } = await requireOwner();
  const params = await searchParams;
  const current = currentPeriod();
  const year = Number(params.year) || current.year;
  const month = Number(params.month) || current.month;
  const result = await supabase.rpc("get_monthly_budget_summary", { p_year: year, p_month: month });
  const summary = result.data as BudgetSummary | null;
  const period = `${String(month).padStart(2, "0")}-${year}`;
  return <PageContainer><ContentColumn>
    <PageHeader title="Monthly budgets" current="Budgets" description="Owner-approved operating spending plans, compared with eligible incurred expense." actions={<><Link className="cds--btn cds--btn--primary" href="/budgets/new">New budget</Link><Link className="cds--btn cds--btn--tertiary" href="/budgets/history">Budget history</Link><Link className="cds--btn cds--btn--tertiary" href="/budgets/analysis">Analysis</Link></>} />
    <form className="budget-period-select" method="get"><label>Month <input type="number" name="month" min="1" max="12" defaultValue={month} /></label><label>Year <input type="number" name="year" min="2000" max="2200" defaultValue={year} /></label><Button type="submit" kind="tertiary">View month</Button></form>
    {result.error || !summary ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Budget data is unavailable" subtitle="Phase 8 migration 017 is prepared locally but is not installed on the hosted database." /> : <><h2 className="budget-period-heading">Budget period {period}</h2><BudgetSummaryPanel summary={summary} /></>}
    <p className="budget-accounting-note">Budget spending plans never create or modify revenue, expenses, cash movements, account balances, or profit. Actual available cash is reported separately in Finance.</p>
  </ContentColumn></PageContainer>;
}
