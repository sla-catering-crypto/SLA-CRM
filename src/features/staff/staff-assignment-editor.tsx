"use client";

import { Button, Checkbox, InlineNotification, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { Add, Copy, TrashCan } from "@carbon/icons-react";
import { formatINR } from "@/lib/format/india";
import { calculateWageBalances, summarizeWages, type WageBalance } from "@/lib/money/staff-wages";
import type { StaffAssignmentDraft } from "./staff-schema";

export type StaffSessionOption = { id: string; name: string; date: string };

const suggestedRoles = ["Head Cook", "Assistant Cook", "Helper", "Serving Staff", "Cleaning Staff", "Supervisor", "Driver"];

export function StaffRoleSelector({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const suggested = suggestedRoles.includes(value);
  const custom = value !== "" && !suggested;
  return <div>
    <Select id={`${id}-role`} labelText="Work type" value={custom ? "custom" : value} onChange={(event) => onChange(event.currentTarget.value === "custom" ? "" : event.currentTarget.value)}>
      <SelectItem value="" text="Choose work type" />
      {suggestedRoles.map((role) => <SelectItem key={role} value={role} text={role} />)}
      <SelectItem value="custom" text="Other / custom role" />
    </Select>
    {custom || value === "" ? <TextInput id={`${id}-custom-role`} labelText="Custom role" value={value} onChange={(event) => onChange(event.currentTarget.value)} /> : null}
  </div>;
}

export function StaffAssignmentRow({
  assignment, index, sessions, onChange, onRemove, onCopy,
}: {
  assignment: StaffAssignmentDraft;
  index: number;
  sessions: StaffSessionOption[];
  onChange: (next: StaffAssignmentDraft) => void;
  onRemove: () => void;
  onCopy: () => void;
}) {
  const update = (patch: Partial<StaffAssignmentDraft>) => onChange({ ...assignment, ...patch });
  const toggleSession = (sessionId: string, checked: boolean) => update({
    sessionClientIds: checked
      ? [...new Set([...assignment.sessionClientIds, sessionId])]
      : assignment.sessionClientIds.filter((id) => id !== sessionId),
  });
  return <article className="staff-assignment-row">
    <div className="staff-assignment-row__heading"><h3>Worker {index + 1}</h3><div>
      <Button type="button" kind="ghost" size="sm" renderIcon={Copy} onClick={onCopy}>Copy to another workday</Button>
      <Button type="button" kind="danger--tertiary" size="sm" renderIcon={TrashCan} onClick={onRemove}>Remove</Button>
    </div></div>
    <div className="booking-fields">
      <TextInput id={`staff-${index}-name`} labelText="Staff name" value={assignment.workerName} onChange={(event) => update({ workerName: event.currentTarget.value })} />
      <TextInput id={`staff-${index}-mobile`} labelText="Mobile number (optional)" type="tel" inputMode="tel" value={assignment.mobileNumber} onChange={(event) => update({ mobileNumber: event.currentTarget.value })} />
      <StaffRoleSelector id={`staff-${index}`} value={assignment.workerRole} onChange={(workerRole) => update({ workerRole })} />
      <TextInput id={`staff-${index}-date`} labelText="Work date" type="date" value={assignment.workDate} onChange={(event) => {
        const workDate = event.currentTarget.value;
        update({ workDate, sessionClientIds: assignment.sessionClientIds.filter((sessionId) => sessions.some((session) => session.id === sessionId && session.date === workDate)) });
      }} />
      <TextInput id={`staff-${index}-salary`} labelText="Agreed daily salary (INR)" inputMode="decimal" value={assignment.agreedSalary} onChange={(event) => update({ agreedSalary: event.currentTarget.value })} />
    </div>
    <fieldset className="staff-assignment-sessions">
      <legend>Assigned meal sessions</legend>
      {sessions.filter((session) => session.date === assignment.workDate).length ? sessions.filter((session) => session.date === assignment.workDate).map((session) => <Checkbox key={session.id} id={`staff-${index}-session-${session.id}`} labelText={session.name} checked={assignment.sessionClientIds.includes(session.id)} onChange={(_event, { checked }) => toggleSession(session.id, checked)} />) : <p>No meal session is scheduled for this work date. Choose a date used by the event sessions.</p>}
    </fieldset>
    <TextArea id={`staff-${index}-notes`} labelText="Staff notes (internal)" rows={2} value={assignment.notes} onChange={(event) => update({ notes: event.currentTarget.value })} />
  </article>;
}

export function StaffSalarySummary({ balances }: { balances: WageBalance[] }) {
  const total = summarizeWages(balances);
  return <dl className="staff-salary-summary" aria-label="Staff wage summary">
    <div><dt>Agreed wages</dt><dd>{formatINR(total.agreed)}</dd></div>
    <div><dt>Incurred wages</dt><dd>{formatINR(total.incurred)}</dd></div>
    <div><dt>Paid wages</dt><dd>{formatINR(total.paid)}</dd></div>
    <div><dt>Pending wages</dt><dd>{formatINR(total.pending)}</dd></div>
  </dl>;
}

export function StaffAssignmentEditor({
  sessions, value, onChange, incurredIds = new Set<string>(), paidById = {},
}: {
  sessions: StaffSessionOption[];
  value: StaffAssignmentDraft[];
  onChange: (assignments: StaffAssignmentDraft[]) => void;
  incurredIds?: Set<string>;
  paidById?: Record<string, string>;
}) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const addAssignment = () => onChange([...value, {
    workerName: "", mobileNumber: "", workerRole: "Helper", workDate: sessions[0]?.date ?? today,
    agreedSalary: "0.00", notes: "", sessionClientIds: sessions[0] ? [sessions[0].id] : [],
  }]);
  const updateAt = (index: number, next: StaffAssignmentDraft) => onChange(value.map((assignment, position) => position === index ? next : assignment));
  const duplicateAt = (index: number) => {
    const source = value[index];
    const sourceDate = new Date(`${source.workDate}T00:00:00Z`);
    sourceDate.setUTCDate(sourceDate.getUTCDate() + 1);
    const nextDate = sourceDate.toISOString().slice(0, 10);
    const target = sessions.find((session) => session.date === nextDate);
    onChange([...value, { ...source, id: undefined, workDate: nextDate, sessionClientIds: target ? [target.id] : [] }]);
  };
  const duplicateKeys = new Set<string>();
  const seen = new Set<string>();
  for (const assignment of value) {
    let mobileIdentity = assignment.mobileNumber.replace(/\D/g, "");
    if (mobileIdentity.length === 12 && mobileIdentity.startsWith("91")) mobileIdentity = mobileIdentity.slice(2);
    const identity = mobileIdentity || assignment.workerName.trim().toLocaleLowerCase("en-IN");
    const key = `${assignment.workDate}:${identity}`;
    if (identity && seen.has(key)) duplicateKeys.add(key);
    seen.add(key);
  }
  const wageAssignments = value.map((assignment, index) => ({
    id: assignment.id ?? `draft-${index}`,
    agreedSalary: /^\d+(?:\.\d{1,2})?$/.test(assignment.agreedSalary) ? assignment.agreedSalary : "0.00",
    incurred: assignment.id ? incurredIds.has(assignment.id) : false,
  }));
  const wageMovements = wageAssignments.flatMap((assignment) => {
    const amount = paidById[assignment.id];
    return amount && amount !== "0.00" ? [{ id: `paid-${assignment.id}`, assignmentId: assignment.id, movementType: "staff_salary_payment" as const, amount }] : [];
  });
  const computedBalances = calculateWageBalances(wageAssignments, wageMovements);
  return <div className="staff-assignment-editor">
    {duplicateKeys.size ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Possible duplicate worker-day assignment" subtitle="The same worker is listed more than once for a workday. Combine the meal-session links into one daily wage row." /> : null}
    {value.map((assignment, index) => <StaffAssignmentRow key={assignment.id ?? `new-${index}`} assignment={assignment} index={index} sessions={sessions} onChange={(next) => updateAt(index, next)} onRemove={() => onChange(value.filter((_row, position) => position !== index))} onCopy={() => duplicateAt(index)} />)}
    <Button type="button" kind="tertiary" renderIcon={Add} onClick={addAssignment}>Add staff</Button>
    <StaffSalarySummary balances={computedBalances} />
  </div>;
}
