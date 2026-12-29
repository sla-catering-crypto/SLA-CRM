import Link from "next/link";
import { InlineNotification, ProgressBar, Tag } from "@carbon/react";
import Decimal from "decimal.js";
import { SummaryTile } from "@/components/page-layout";
import { formatINR } from "@/lib/format/india";
import { calculateBudget, calculateCategoryBudget, formatPercent } from "./calculations";

export type BudgetCategorySummary = { category_id: string | null; label: string; allocated: string; incurred: string; paid: string; pending: string; remaining: string; utilization_percent: number | null };
export type BudgetSummary = {
  configured: boolean; budget_id: string | null; year: number; month: number; status: string | null; revision: number | null;
  budget_total: string | null; allocated_total: string; unallocated_planned: string | null; incurred_total: string; paid_total: string; pending_total: string;
  remaining: string | null; overspending: string | null; utilization_percent: number | null; categories: BudgetCategorySummary[];
};

export function BudgetSummaryPanel({ summary }: { summary: BudgetSummary }) {
  const calculation = calculateBudget({ configured: summary.configured, total: summary.budget_total, incurred: summary.incurred_total, paid: summary.paid_total });
  const unbudgeted = summary.categories.filter((row) => new Decimal(row.allocated).isZero()).reduce((sum, row) => sum.plus(row.incurred), new Decimal(0));
  const statusLabel = calculation.status === "not-configured" ? "Budget not configured" : calculation.status === "no-spending-limit" ? "Unbudgeted spending" : calculation.status.replaceAll("-", " ");
  const progress = calculation.utilizationPercent === null ? 0 : Math.min(100, Number(calculation.utilizationPercent));
  return <section className="budget-summary" aria-label="Monthly budget summary">
    {!summary.configured ? <InlineNotification kind="info" lowContrast hideCloseButton title="Budget not configured" subtitle="Actual eligible expenditure is still shown below. No spending limit is assumed." /> : summary.status !== "approved" ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Draft budget" subtitle="This budget has not been approved. Actual spending is visible, but there is no active owner-approved limit." /> : null}
    <div className="summary-grid">
      <SummaryTile label="Monthly operating budget" detail={summary.status === "approved" ? "Owner-approved spending plan" : "Draft or missing"}><span>{summary.budget_total === null ? "Not configured" : formatINR(summary.budget_total)}</span></SummaryTile>
      <SummaryTile label="Incurred expenditure" detail="Expense obligations counted once by budget date"><span>{formatINR(summary.incurred_total)}</span></SummaryTile>
      <SummaryTile label="Paid expenditure" detail="Current net linked supplier and wage settlements"><span>{formatINR(summary.paid_total)}</span></SummaryTile>
      <SummaryTile label="Pending payments" detail="Incurred less net paid, floored at zero"><span>{formatINR(summary.pending_total)}</span></SummaryTile>
      <SummaryTile label="Budget remaining" detail="Plan less incurred; may be negative"><span>{summary.remaining === null ? "Not calculated" : formatINR(summary.remaining)}</span></SummaryTile>
      <SummaryTile label="Unbudgeted spending" detail="Spend in categories with no allocation"><span>{formatINR(unbudgeted.toFixed(2))}</span></SummaryTile>
    </div>
    {summary.configured ? <section className="budget-progress-panel"><div><h2>Budget utilization</h2><Tag type={calculation.status === "overspent" ? "red" : calculation.status === "critical" || calculation.status === "exhausted" ? "magenta" : calculation.status === "approaching-limit" ? "warm-gray" : "green"}>{statusLabel}</Tag></div>
      <ProgressBar label="Monthly operating budget utilization" value={progress} max={100} status={calculation.status === "overspent" ? "error" : calculation.status === "exhausted" ? "finished" : "active"} helperText={formatPercent(calculation.utilizationPercent)} />
      {calculation.overspending && new Decimal(calculation.overspending).gt(0) ? <p>Overspending: <strong>{formatINR(calculation.overspending)}</strong></p> : null}
    </section> : null}
    <section className="budget-category-section"><h2>Category budgets and actual spending</h2>
      {!summary.categories.length ? <p>No eligible expenditure or category allocations are recorded for this month.</p> : <div className="budget-category-list">{summary.categories.map((row) => {
        const status = calculateCategoryBudget({ allocated: row.allocated, incurred: row.incurred, paid: row.paid });
        const unbudgetedCategory = new Decimal(row.allocated).isZero() && new Decimal(row.incurred).gt(0);
        const barValue = status.utilizationPercent === null ? 0 : Math.min(100, Number(status.utilizationPercent));
        return <article className="budget-category-card" key={`${row.category_id ?? "unbudgeted"}:${row.label}`}>
          <div className="budget-category-card__heading"><h3>{row.label}</h3><Tag type={unbudgetedCategory ? "warm-gray" : status.status === "overspent" ? "red" : status.status === "critical" || status.status === "exhausted" ? "magenta" : status.status === "approaching-limit" ? "blue" : "green"}>{unbudgetedCategory ? "Unbudgeted" : status.status.replaceAll("-", " ")}</Tag></div>
          <dl><div><dt>Budgeted</dt><dd>{formatINR(row.allocated)}</dd></div><div><dt>Incurred</dt><dd>{formatINR(row.incurred)}</dd></div><div><dt>Paid</dt><dd>{formatINR(row.paid)}</dd></div><div><dt>Pending</dt><dd>{formatINR(row.pending)}</dd></div><div><dt>Remaining</dt><dd>{formatINR(row.remaining)}</dd></div><div><dt>Utilization</dt><dd>{formatPercent(status.utilizationPercent)}</dd></div></dl>
          {!unbudgetedCategory ? <ProgressBar label={`${row.label} budget utilization`} value={barValue} max={100} status={status.status === "overspent" ? "error" : status.status === "exhausted" ? "finished" : "active"} helperText={formatPercent(status.utilizationPercent)} /> : null}
        </article>;
      })}</div>}
    </section>
    {summary.budget_id ? <p><Link href={`/budgets/${summary.budget_id}`}>Open budget details and revision history</Link></p> : null}
    <p className="budget-accounting-note">Budget consumption is incurred expense, not cash flow. It includes unpaid eligible expenses. Owner movements, transfers, refunds and asset purchases are excluded.</p>
  </section>;
}
