"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";

import { useMemo, useState, useTransition } from "react";
import { Button, Checkbox, InlineNotification, Select, SelectItem, TextInput } from "@carbon/react";
import { createUserInvitation, linkVerifiedStaffProfile, resendUserInvitation, revokeUserInvitation, revokeVerifiedStaffLink, setUserPermissionOverrides, updateManagedProfile, type UserActionState } from "./actions";
import { permissionDefinitions, rolePermissionDefaults, type AppRole } from "@/lib/auth/permissions";
import type { ManagedProfile } from "./queries";

const initialState: UserActionState = { ok: false, message: "" };

async function performUserOperation(operation: () => Promise<UserActionState>): Promise<UserActionState> {
  try { return await operation(); }
  catch { return { ok: false, message: "The account operation could not be confirmed. Your entries are retained; review its current status before retrying." }; }
}

export function InvitationForm() {
  const [state, formAction, pending] = useSafeActionState(createUserInvitation, initialState);
  return <PreservedForm action={formAction} className="user-management-form">
    <TextInput id="displayName" name="displayName" labelText="Full name" required maxLength={120} />
    <TextInput id="email" name="email" type="email" labelText="Email address" required maxLength={254} />
    <TextInput id="mobileNumber" name="mobileNumber" type="tel" labelText="Mobile number (optional)" maxLength={20} />
    <Select id="roleCode" name="roleCode" labelText="Role" defaultValue="admin">
      <SelectItem value="admin" text="Admin" /><SelectItem value="accountant" text="Accountant" /><SelectItem value="staff" text="Staff" />
    </Select>
    <TextInput id="designation" name="designation" labelText="Designation (optional)" maxLength={120} />
    <TextInput id="joiningDate" name="joiningDate" type="date" labelText="Joining date (optional)" />
    <TextInput id="reason" name="reason" labelText="Invitation reason" helperText="This reason is retained in the audit log." required minLength={8} maxLength={500} />
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Invitation status" : "Invitation not sent"} subtitle={state.message} /> : null}
    <Button type="submit" disabled={pending}>{pending ? "Sending invitation…" : "Send invitation"}</Button>
  </PreservedForm>;
}

export function ProfileEditForm({ profile }: Readonly<{ profile: ManagedProfile }>) {
  const [state, formAction, pending] = useSafeActionState(updateManagedProfile, initialState);
  return <PreservedForm action={formAction} className="user-management-form">
    <input type="hidden" name="userId" value={profile.id} /><input type="hidden" name="expectedRevision" value={profile.access_revision} /><input type="hidden" name="wasActive" value={String(profile.active)} />
    <TextInput id="displayName" name="displayName" labelText="Full name" defaultValue={profile.display_name} required maxLength={120} />
    <TextInput id="email" labelText="Email address" value={profile.email} readOnly />
    <TextInput id="mobileNumber" name="mobileNumber" type="tel" labelText="Mobile number" defaultValue={profile.mobile_number ?? ""} maxLength={20} />
    <Select id="roleCode" name="roleCode" labelText="Role" defaultValue={profile.role_code} disabled={profile.role_code === "super_admin"}>
      {profile.role_code === "super_admin" ? <SelectItem value="super_admin" text="Super Admin" /> : null}
      <SelectItem value="admin" text="Admin" /><SelectItem value="accountant" text="Accountant" /><SelectItem value="staff" text="Staff" />
    </Select>
    {profile.role_code === "super_admin" ? <input type="hidden" name="roleCode" value="admin" /> : null}
    <TextInput id="designation" name="designation" labelText="Designation" defaultValue={profile.designation} maxLength={120} />
    <TextInput id="joiningDate" name="joiningDate" type="date" labelText="Joining date" defaultValue={profile.joining_date ?? ""} />
    <Select id="active" name="active" labelText="Account status" defaultValue={String(profile.active)} disabled={profile.role_code === "super_admin"}>
      <SelectItem value="true" text="Active" /><SelectItem value="false" text="Inactive" />
    </Select>
    {profile.role_code === "super_admin" ? <input type="hidden" name="active" value="true" /> : null}
    <TextInput id="reason" name="reason" labelText="Reason for change" required minLength={8} maxLength={500} />
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Profile updated" : "Profile not updated"} subtitle={state.message} /> : null}
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
  </PreservedForm>;
}

export function InvitationActions({ invitationId, status }: Readonly<{ invitationId: string; status: string }>) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  return <div className="user-row-actions">
    {status === "sent" ? <Button kind="tertiary" size="sm" disabled={pending} onClick={() => startTransition(async () => { const result = await performUserOperation(() => resendUserInvitation(invitationId)); setMessage(result.message); })}>Resend</Button> : null}
    {["reserved", "sent"].includes(status) ? <>
      <TextInput id={`revoke-reason-${invitationId}`} labelText="Revocation reason" value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
      <Button kind="danger--tertiary" size="sm" disabled={pending || reason.trim().length < 8} onClick={() => startTransition(async () => { const result = await performUserOperation(() => revokeUserInvitation(invitationId, reason)); setMessage(result.message); })}>Revoke</Button>
    </> : null}
    {message ? <span role="status">{message}</span> : null}
  </div>;
}

export interface StaffLinkCandidate {
  booking_staff_id: string;
  booking_code: string;
  worker_name: string;
  mobile_hint: string | null;
  work_date: string;
  worker_role: string;
  assignment_status: string;
}

export interface StaffProfileLink {
  link_id: string;
  booking_staff_id: string;
  booking_code: string;
  work_date: string;
  worker_role: string;
  verified_at: string;
  revoked_at: string | null;
  reason: string;
}

export function StaffIdentityLinkManager({ profileId, candidates, links }: Readonly<{ profileId: string; candidates: StaffLinkCandidate[]; links: StaffProfileLink[] }>) {
  const [state, formAction, pending] = useSafeActionState(linkVerifiedStaffProfile, initialState);
  const [confirmed, setConfirmed] = useState(false);
  const [selected, setSelected] = useState("");
  return <div className="staff-link-manager">
    <h3>Explicit worker identity links</h3>
    <p>Names and mobile numbers are shown only to help a Super Admin manually verify a record. The system never links by name or phone automatically.</p>
    <ul>{links.map((link) => <li key={link.link_id}>{link.booking_code} · {link.work_date} · {link.worker_role} · {link.revoked_at ? "Revoked" : "Active"}{!link.revoked_at ? <StaffLinkRevoke linkId={link.link_id} /> : null}</li>)}</ul>
    <PreservedForm action={formAction} className="user-management-form">
      <input type="hidden" name="profileId" value={profileId} /><input type="hidden" name="bookingStaffId" value={selected} /><input type="hidden" name="identityVerified" value={confirmed ? "confirmed" : ""} />
      <Select id={`worker-record-${profileId}`} labelText="Worker record to link" value={selected} onChange={(event) => setSelected(event.currentTarget.value)}>
        <SelectItem value="" text="Choose one worker record" />
        {candidates.map((candidate) => <SelectItem key={candidate.booking_staff_id} value={candidate.booking_staff_id} text={`${candidate.work_date} · ${candidate.worker_name} · ${candidate.mobile_hint ?? "no phone"} · ${candidate.booking_code} · ${candidate.worker_role}`} />)}
      </Select>
      <Checkbox id={`worker-verified-${profileId}`} labelText="I independently verified this specific worker record with the staff member." checked={confirmed} onChange={(_event, data) => setConfirmed(data.checked)} />
      <TextInput id={`worker-reason-${profileId}`} name="reason" labelText="Verification method and reason" required minLength={8} maxLength={500} />
      {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Identity linked" : "Identity not linked"} subtitle={state.message} /> : null}
      <Button type="submit" disabled={pending || !selected || !confirmed}>{pending ? "Saving link…" : "Link verified worker record"}</Button>
    </PreservedForm>
  </div>;
}

function StaffLinkRevoke({ linkId }: Readonly<{ linkId: string }>) {
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  return <span className="staff-link-revoke"><TextInput id={`staff-link-reason-${linkId}`} labelText="Revocation reason" value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
    <Button kind="danger--tertiary" size="sm" disabled={pending || reason.trim().length < 8} onClick={() => startTransition(async () => { const result = await performUserOperation(() => revokeVerifiedStaffLink(linkId, reason)); setMessage(result.message); })}>Revoke access</Button>{message ? <span role="status">{message}</span> : null}</span>;
}

export function PermissionOverrideForm({ profile, currentOverrides }: Readonly<{ profile: ManagedProfile; currentOverrides: Array<{ permission_code: string; allowed: boolean }> }>) {
  const defaults = rolePermissionDefaults[profile.role_code as AppRole];
  const [effective, setEffective] = useState<Record<string, boolean>>(() => {
    const values = Object.fromEntries(permissionDefinitions.map(([code]) => [code, defaults.includes(code)]));
    currentOverrides.forEach((override) => { values[override.permission_code] = override.allowed; });
    return values;
  });
  const [state, formAction, pending] = useSafeActionState(setUserPermissionOverrides, initialState);
  const overrides = useMemo(() => permissionDefinitions.flatMap(([code, , , ownerOnly]) => {
    if (ownerOnly || effective[code] === defaults.includes(code)) return [];
    return [{ permission_code: code, allowed: effective[code] }];
  }), [defaults, effective]);
  const modules = [...new Set(permissionDefinitions.map(([, module]) => module))];
  return <PreservedForm action={formAction} className="user-management-form">
    <input type="hidden" name="userId" value={profile.id} /><input type="hidden" name="expectedRevision" value={profile.access_revision} />
    <input type="hidden" name="overrides" value={JSON.stringify(overrides)} />
    <p>Changes below become explicit grants or denials. Owner-only permissions are locked and cannot be added through this editor.</p>
    {modules.map((module) => <fieldset className="permission-group" key={module}><legend>{module.replaceAll("_", " ")}</legend>
      {permissionDefinitions.filter((definition) => definition[1] === module).map(([code, , label, ownerOnly]) => <Checkbox key={code} id={`${profile.id}-${code}`} labelText={`${label}${ownerOnly ? " (Super Admin only)" : ""}`} checked={ownerOnly ? false : Boolean(effective[code])} disabled={ownerOnly} onChange={(_event, data) => setEffective((previous) => ({ ...previous, [code]: data.checked }))} />)}
    </fieldset>)}
    <TextInput id="permissionReason" name="reason" labelText="Reason for permission change" required minLength={8} maxLength={500} />
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Permissions saved" : "Permissions not saved"} subtitle={state.message} /> : null}
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save permission overrides"}</Button>
  </PreservedForm>;
}
