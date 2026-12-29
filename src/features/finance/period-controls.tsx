"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";

import { useState } from "react";
import { Button, Checkbox, InlineNotification, TextArea, TextInput } from "@carbon/react";
import { closeFinancialPeriod, reopenFinancialPeriod, type PeriodActionState } from "./period-actions";

const initialState: PeriodActionState = { ok: false, message: "" };

export function CloseFinancialPeriodForm({ defaultMonth, requestKey }: { defaultMonth: string; requestKey: string }) {
  const [state, action, pending] = useSafeActionState(closeFinancialPeriod, initialState);
  const [periodStart, setPeriodStart] = useState(defaultMonth);
  return <PreservedForm action={action} className="period-close-form">
    <TextInput id="period_month" name="period_month" type="month" value={periodStart.slice(0, 7)} onChange={(event) => setPeriodStart(`${event.currentTarget.value}-01`)} labelText="Month to close" required />
    <input type="hidden" name="period_start" value={periodStart} />
    <p>Closure records an immutable review snapshot. All active accounts must have a zero difference reconciliation for the final day of that month.</p>
    <Checkbox id="accounts_reconciled" name="accounts_reconciled" labelText="Every active cash and bank account was reconciled for the month end." />
    <Checkbox id="missing_receipts_reviewed" name="missing_receipts_reviewed" labelText="Missing receipts and customer credits were reviewed." />
    <Checkbox id="unpaid_obligations_reviewed" name="unpaid_obligations_reviewed" labelText="Unpaid supplier and staff obligations were reviewed." />
    <Checkbox id="unallocated_costs_reviewed" name="unallocated_costs_reviewed" labelText="Unallocated bills and costs were reviewed." />
    <input type="hidden" name="request_key" value={requestKey} />
    <Button type="submit" disabled={pending}>{pending ? "Closing month…" : "Close financial month"}</Button>
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Month closed" : "Month not closed"} subtitle={state.message} /> : null}
  </PreservedForm>;
}

export function ReopenFinancialPeriodForm({ periodStart, requestKey }: { periodStart: string; requestKey: string }) {
  const [state, action, pending] = useSafeActionState(reopenFinancialPeriod, initialState);
  const id = `reopen-${periodStart}`;
  return <PreservedForm action={action} className="period-reopen-form">
    <input type="hidden" name="period_start" value={periodStart} />
    <input type="hidden" name="request_key" value={requestKey} />
    <TextArea id={`${id}-reason`} name="reason" labelText="Reopening reason" rows={2} minLength={5} maxLength={1000} required />
    <Button type="submit" kind="danger--tertiary" disabled={pending}>{pending ? "Reopening…" : "Reopen month"}</Button>
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Month reopened" : "Month remains closed"} subtitle={state.message} /> : null}
  </PreservedForm>;
}
