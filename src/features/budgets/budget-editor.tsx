"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button, Checkbox, InlineNotification, NumberInput, TextArea, TextInput } from "@carbon/react";
import Decimal from "decimal.js";
import { saveBudgetAction } from "./actions";

type Category = { id: string; label: string; cost_group: string };
type Allocation = { category_id: string; allocated_amount: string };

export function BudgetEditor({ year, month, total = "0.00", notes = "", categories, allocations = [], id, revision }: {
  year: number; month: number; total?: string; notes?: string; categories: Category[]; allocations?: Allocation[]; id?: string; revision?: number;
}) {
  const [state, action, pending] = useSafeActionState(saveBudgetAction, { error: "" });
  const [amounts, setAmounts] = useState(() => Object.fromEntries(allocations.map((row) => [row.category_id, row.allocated_amount])) as Record<string, string>);
  const [enabled, setEnabled] = useState(() => Object.fromEntries(allocations.map((row) => [row.category_id, true])) as Record<string, boolean>);
  const [totalAmount, setTotalAmount] = useState(total);
  const [periodMonth, setPeriodMonth] = useState(month);
  const [periodYear, setPeriodYear] = useState(year);
  const serial = useMemo(() => JSON.stringify(categories.filter((category) => enabled[category.id]).map((category) => ({ categoryId: category.id, amount: amounts[category.id] ?? "0" }))), [amounts, categories, enabled]);
  const allocationTotal = useMemo(() => categories.reduce((sum, category) => {
    try { return enabled[category.id] ? sum.plus(amounts[category.id] || "0") : sum; } catch { return sum; }
  }, new Decimal(0)), [amounts, categories, enabled]);
  return <PreservedForm action={action} className="budget-editor">
    {state.error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Budget not saved" subtitle={state.error} /> : null}
    {state.budgetId ? <><InlineNotification kind="success" lowContrast hideCloseButton title="Draft saved" subtitle="The draft is saved and still needs owner approval." /><p><Link href={`/budgets/${state.budgetId}`}>Review the budget page</Link>.</p></> : null}
    {id ? <><input type="hidden" name="id" value={id} /><input type="hidden" name="revision" value={revision} /></> : null}
    <NumberInput id="budget-month" name="month" label="Budget month (1–12)" min={1} max={12} step={1} value={periodMonth} onChange={(_event, value) => setPeriodMonth(Number(value.value ?? month))} />
    <NumberInput id="budget-year" name="year" label="Budget year" min={2000} max={2200} step={1} value={periodYear} onChange={(_event, value) => setPeriodYear(Number(value.value ?? year))} />
    <NumberInput id="budget-total" name="total" label="Approved monthly operating budget (INR)" min={0} step={0.01} value={totalAmount} onChange={(_event, stateValue) => setTotalAmount(String(stateValue.value ?? "0"))} />
    <p>Category allocation total: ₹{allocationTotal.toFixed(2)} · Unallocated plan: ₹{new Decimal(totalAmount || "0").minus(allocationTotal).toFixed(2)}</p>
    <section className="budget-allocation-editor"><h2>Category allocations</h2><p>Leave a category at ₹0.00 to mark it as intentionally unallocated. Actual spend in categories without an allocation remains visible.</p>
      {categories.map((category) => <div className="budget-allocation-editor__row" key={category.id}>
        <Checkbox id={`include-category-${category.id}`} labelText={`Budget ${category.label} (${category.cost_group})`} checked={enabled[category.id] ?? false} onChange={(_event, value) => setEnabled((previous) => ({ ...previous, [category.id]: value.checked }))} />
        <NumberInput id={`category-${category.id}`} label={`${category.label} allocation (INR)`} min={0} step={0.01} value={amounts[category.id] ?? "0.00"} disabled={!enabled[category.id]} onChange={(_event, stateValue) => setAmounts((previous) => ({ ...previous, [category.id]: String(stateValue.value ?? "0") }))} />
      </div>)}
      <input type="hidden" name="allocations" value={serial} />
    </section>
    <TextArea id="budget-notes" name="notes" labelText="Notes" defaultValue={notes} rows={3} />
    <TextInput id="budget-reason" name="reason" labelText={id ? "Revision reason" : "Planning note / reason"} defaultValue={id ? "" : "Initial monthly budget"} required />
    {allocationTotal.gt(totalAmount || 0) ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Allocation exceeds total" subtitle="Reduce category allocations or increase the budget total before saving." /> : null}
    <Button type="submit" disabled={pending || allocationTotal.gt(totalAmount || 0)}>{pending ? "Saving…" : id ? "Save budget revision" : "Save draft budget"}</Button>
    <p className="budget-helper">Saving creates or revises a draft. The owner must approve it separately. No financial transaction is created.</p>
  </PreservedForm>;
}
