"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, InlineNotification, Modal, TextArea, TextInput } from "@carbon/react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { manageRecordLifecycleBatch, previewRecordLifecycleBatch, type RecordLifecycleAction, type RecordLifecycleType } from "./actions";

type PreviewRow = { exists?: boolean; entity_id?: string; record_label?: string; current_state?: string; business_state?: string; dependencies?: Record<string, unknown>; permanent_delete_eligible?: boolean; protected_reason?: string };

export function BulkRecordActions({ entityType, entityIds, userEmail, actions, onDone }: {
  entityType: RecordLifecycleType;
  entityIds: string[];
  userEmail?: string;
  actions: RecordLifecycleAction[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [action, setAction] = useState<RecordLifecycleAction | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(true);

  async function open(actionValue: RecordLifecycleAction) {
    if (!entityIds.length) return;
    setBusy(true);
    setAction(actionValue);
    setMessage("");
    setReason("");
    setConfirmation("");
    setPassword("");
    setCode("");
    setRows(await previewRecordLifecycleBatch(entityType, entityIds));
    setBusy(false);
  }

  const eligibleCount = rows.filter((row) => {
    if (row.exists !== true) return false;
    if (action === "archive") {
      if (row.current_state !== "active") return false;
      if (entityType === "customer") return Number(row.dependencies?.open_bookings ?? 0) === 0;
      if (entityType === "booking" || entityType === "outside_vanta") return row.business_state === "completed" || row.business_state === "cancelled";
      if (entityType === "meal_session") return row.business_state === "completed" || row.business_state === "cancelled";
      if (entityType === "budget_draft") return row.business_state === "draft";
      return true;
    }
    if (action === "remove") {
      if (row.current_state === "recycle_bin" || row.current_state === "permanently_deleted") return false;
      if (entityType === "customer" && Number(row.dependencies?.open_bookings ?? 0) > 0) return false;
      if ((entityType === "booking" || entityType === "outside_vanta") && !["draft", "completed", "cancelled"].includes(row.business_state ?? "")) return false;
      if (entityType === "budget_draft" && row.business_state !== "draft") return false;
      return true;
    }
    if (action === "restore") return row.current_state === "archived" || row.current_state === "recycle_bin";
    return (row.current_state === "archived" || row.current_state === "recycle_bin") && row.permanent_delete_eligible === true;
  }).length;
  const canSubmit = rows.length === entityIds.length && eligibleCount === entityIds.length && reason.trim().length >= 3 && !busy
    && password.length > 0 && /^\d{6,8}$/.test(code)
    && (action !== "permanent_delete" || confirmation === "DELETE");

  async function verifyRecentMfa() {
    if (!userEmail || password.length === 0 || !/^\d{6,8}$/.test(code)) return "Enter the owner password and current authenticator code.";
    const supabase = createSupabaseBrowserClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: userEmail, password });
    if (signInError) return "Owner sign-in could not be verified.";
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp?.find((item) => item.status === "verified");
    if (factorsError || !factor) return "A verified authenticator factor is required for permanent deletion.";
    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (challengeError || !challenge) return "A fresh MFA challenge could not be created.";
    const { error: verifyError } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.id, code });
    return verifyError ? "The authenticator code was not accepted. Try the current code." : null;
  }

  async function submit() {
    if (!action) return;
    setBusy(true);
    setMessage("");
    try {
      const mfaError = await verifyRecentMfa();
      if (mfaError) { setMessage(mfaError); setIsError(true); setBusy(false); return; }
      const result = await manageRecordLifecycleBatch({ entityType, entityIds, action, reason, confirmation });
      setMessage(result.message);
      setIsError(!result.ok);
      if (result.ok) {
        setTimeout(() => { setAction(null); onDone(); router.refresh(); }, 350);
      }
    } catch {
      setMessage("Bulk cleanup was not confirmed. Refresh and review the selected records before retrying.");
      setIsError(true);
    } finally {
      setBusy(false);
    }
  }

  const title = action === "archive" ? "Archive selected records" : action === "remove" ? "Move selected records to Recycle Bin" : action === "restore" ? "Restore selected records" : "Delete eligible drafts permanently";
  return <div className="bulk-record-actions">
    <span aria-live="polite">{entityIds.length} selected</span>
    {actions.includes("archive") ? <Button size="sm" kind="tertiary" disabled={!entityIds.length} onClick={() => void open("archive")}>Bulk archive</Button> : null}
    {actions.includes("remove") ? <Button size="sm" kind="tertiary" disabled={!entityIds.length} onClick={() => void open("remove")}>Move selected to Recycle Bin</Button> : null}
    {actions.includes("restore") ? <Button size="sm" kind="tertiary" disabled={!entityIds.length} onClick={() => void open("restore")}>Bulk restore</Button> : null}
    {actions.includes("permanent_delete") ? <Button size="sm" kind="danger--tertiary" disabled={!entityIds.length} onClick={() => void open("permanent_delete")}>Delete eligible permanently</Button> : null}
    <Modal open={action !== null} danger={action === "permanent_delete"} modalHeading={title} primaryButtonText={busy ? "Working…" : title} primaryButtonDisabled={!canSubmit} secondaryButtonText="Cancel" onRequestClose={() => setAction(null)} onRequestSubmit={() => void submit()}>
      <p>Selected: {entityIds.length}. Eligible: {eligibleCount}. Protected or unavailable: {Math.max(0, entityIds.length - eligibleCount)}.</p>
      <ul className="bulk-record-actions__preview">{rows.map((row) => <li key={row.entity_id ?? row.record_label}>{row.record_label ?? "Record unavailable"}: {row.exists === true && (action !== "permanent_delete" || row.permanent_delete_eligible) ? "eligible" : row.protected_reason || `current state ${row.current_state ?? "unavailable"}`}{Object.keys(row.dependencies ?? {}).length ? ` · ${Object.entries(row.dependencies ?? {}).map(([key, value]) => `${key.replaceAll("_", " ")} ${String(value)}`).join(", ")}` : ""}</li>)}</ul>
      {action === "remove" ? <p>This affects only the selected IDs above. No unselected record is included.</p> : null}
      <p>Verify recent Super Admin MFA before executing a bulk cleanup action.</p>
      {action === "permanent_delete" ? <>
        <p>This action cannot be undone. Only unposted drafts without protected dependencies can be deleted. Type <strong>DELETE</strong> to confirm.</p>
        <TextInput id="bulk-record-delete-confirm" labelText="Type DELETE to confirm" value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} />
      </> : null}
      <TextInput id="bulk-record-owner-password" type="password" labelText="Super Admin password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} autoComplete="current-password" />
      <TextInput id="bulk-record-owner-code" labelText="Authenticator code" value={code} onChange={(event) => setCode(event.currentTarget.value)} inputMode="numeric" autoComplete="one-time-code" />
      <TextArea id="bulk-record-reason" labelText="Reason" value={reason} onChange={(event) => setReason(event.currentTarget.value)} maxCount={500} enableCounter />
      {message ? <InlineNotification kind={isError ? "error" : "success"} lowContrast hideCloseButton title={isError ? "Bulk operation needs attention" : "Records updated"} subtitle={message} /> : null}
    </Modal>
  </div>;
}
