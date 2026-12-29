"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";

import { useState } from "react";
import { Button, Checkbox, InlineNotification, NumberInput, TimePicker } from "@carbon/react";
import { saveNotificationPreferencesAction } from "./actions";

type Preferences = {
  event_reminders?: boolean; finance_reminders?: boolean; budget_alerts?: boolean; monthly_summary?: boolean;
  reminder_three_days?: boolean; reminder_one_day?: boolean; reminder_event_day?: boolean; preparation_time?: string | null; completion_delay_minutes?: number | null;
};

export function NotificationPreferencesForm({ initial }: { initial: Preferences }) {
  const [state, action, pending] = useSafeActionState(saveNotificationPreferencesAction, { ok: false, message: "" });
  const prep = initial.preparation_time?.slice(0, 5) ?? "";
  const [preparationTime, setPreparationTime] = useState(prep);
  return <PreservedForm action={action} className="notification-preferences-form">
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Saved" : "Not saved"} subtitle={state.message} /> : null}
    <fieldset><legend>Reminder types</legend>
      <Checkbox id="event_reminders" name="event_reminders" labelText="Catering session reminders" defaultChecked={initial.event_reminders ?? true} />
      <Checkbox id="finance_reminders" name="finance_reminders" labelText="Outstanding payment and wage reminders" defaultChecked={initial.finance_reminders ?? false} />
      <Checkbox id="budget_alerts" name="budget_alerts" labelText="Budget threshold alerts" defaultChecked={initial.budget_alerts ?? true} />
      <Checkbox id="monthly_summary" name="monthly_summary" labelText="First-day monthly review reminder" defaultChecked={initial.monthly_summary ?? true} />
    </fieldset>
    <fieldset><legend>Event schedule</legend>
      <Checkbox id="reminder_three_days" name="reminder_three_days" labelText="Three days before each session" defaultChecked={initial.reminder_three_days ?? true} />
      <Checkbox id="reminder_one_day" name="reminder_one_day" labelText="One day before each session" defaultChecked={initial.reminder_one_day ?? true} />
      <Checkbox id="reminder_event_day" name="reminder_event_day" labelText="Event day at 6:00 AM IST, when that is before the session" defaultChecked={initial.reminder_event_day ?? true} />
      <TimePicker id="preparation_time" labelText="Optional preparation reminder time (IST, 24-hour format)" pattern="^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$" value={preparationTime} onChange={(event) => setPreparationTime(event.currentTarget.value)} />
      <input type="hidden" name="preparation_time" value={preparationTime} />
      <NumberInput id="completion_delay_minutes" name="completion_delay_minutes" label="Optional completion review delay in minutes" min={15} max={1440} step={15} value={initial.completion_delay_minutes ?? ""} helperText="A reminder asks for owner review and never marks a session complete." />
    </fieldset>
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</Button>
  </PreservedForm>;
}
