"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Delete, Edit, Undo, TrashCan, View } from "@carbon/icons-react";
import { InlineNotification, Modal, OverflowMenu, OverflowMenuItem, TextArea, TextInput } from "@carbon/react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { manageRecordLifecycle, previewRecordLifecycle, type RecordLifecycleAction, type RecordLifecycleType } from "./actions";
import { lifecycleFailureMessage } from "./lifecycle-failure-message";

type MenuAction = Extract<RecordLifecycleAction, "archive" | "remove" | "restore" | "permanent_delete">;

async function browserRequestHash(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function RecordActionsMenu({
  entityType,
  entityId,
  label,
  state = "active",
  viewHref,
  editHref,
  userEmail,
  allowManage = true,
  permanentDeleteEligible = false,
  archiveEligible = true,
}: Readonly<{
  entityType: RecordLifecycleType;
  entityId: string;
  label: string;
  state?: string;
  viewHref?: string;
  editHref?: string;
  userEmail?: string;
  allowManage?: boolean;
  permanentDeleteEligible?: boolean;
  archiveEligible?: boolean;
}>) {
  const router = useRouter();
  const [action, setAction] = useState<MenuAction | null>(null);
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageKind, setMessageKind] = useState<"error" | "success">("error");

  const isRemoved = state === "recycle_bin" || state === "archived";
  const permanentAllowed = entityType === "customer" || entityType === "booking" || entityType === "outside_vanta" || entityType === "meal_session" || entityType === "staff_assignment" || entityType === "supplier" || entityType === "budget_draft";

  function close() {
    setAction(null);
    setReason("");
    setConfirmation("");
    setPassword("");
    setCode("");
    setPreview(null);
    setMessage("");
  }

  async function chooseAction(nextAction: MenuAction) {
    setAction(nextAction);
    setPreview(null);
    setMessage("");
    setBusy(true);
    try {
      const result = await previewRecordLifecycle(entityType, entityId);
      setPreview(result);
      if (!result) setMessage("Record dependencies could not be loaded. Refresh and try again.");
    } catch {
      setMessage("Record dependencies could not be loaded. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }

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
    if (verifyError) return "The authenticator code was not accepted. Try the current code.";
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) return "MFA succeeded, but the refreshed session could not be saved. Sign in again and retry.";
    const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError || assurance?.currentLevel !== "aal2") return "MFA succeeded, but the active session did not reach AAL2. Sign in again and retry.";
    return null;
  }

  async function submit() {
    if (!action) return;
    setBusy(true);
    setMessage("");
    try {
      if (action === "permanent_delete") {
        const mfaError = await verifyRecentMfa();
        if (mfaError) { setMessage(mfaError); return; }
        const supabase = createSupabaseBrowserClient();
        // Send the destructive RPC with the session that just completed MFA; Postgres remains the authorization boundary.
        const request = { entityType, entityId, action, reason, confirmation };
        const requestHash = await browserRequestHash(request);
        const { data, error } = await supabase.rpc("manage_record_lifecycle", {
          p_entity_type: entityType,
          p_entity_id: entityId,
          p_action: action,
          p_reason: reason,
          p_confirmation: confirmation,
          p_request_key: crypto.randomUUID(),
          p_request_hash: requestHash,
        });
        if (error || !data?.current_state) {
          setMessage(lifecycleFailureMessage(action, error ? { code: error.code, message: error.message } : null));
          const latestPreview = await previewRecordLifecycle(entityType, entityId);
          if (latestPreview) setPreview(latestPreview);
          return;
        }
        setMessageKind("success");
        setMessage("Eligible draft permanently deleted.");
        setTimeout(() => { close(); router.refresh(); }, 350);
        return;
      }
      const result = await manageRecordLifecycle({ entityType, entityId, action, reason, confirmation });
      setMessage(result.message);
      setMessageKind(result.ok ? "success" : "error");
      if (result.ok) {
        setTimeout(() => { close(); router.refresh(); }, 350);
      }
    } catch {
      setMessage("The record action did not complete. Refresh the page and check the record state before retrying.");
    } finally {
      if (action === "permanent_delete") {
        setPassword("");
        setCode("");
      }
      setBusy(false);
    }
  }

  const actionLabel = action === "archive" ? "Archive" : action === "remove" ? "Move to Recycle Bin" : action === "restore" ? "Restore" : "Delete permanently";
  const dependencyData = typeof preview?.dependencies === "object" && preview.dependencies !== null ? preview.dependencies as Record<string, unknown> : {};
  const dependencyLines = Object.entries(dependencyData).filter(([, value]) => value !== 0 && value !== false && value !== null && value !== "");
  const businessState = typeof preview?.business_state === "string" ? preview.business_state : "";
  const previewState = typeof preview?.current_state === "string" ? preview.current_state : state;
  const archiveAllowed = entityType === "customer" ? Number(dependencyData.open_bookings ?? 0) === 0
    : entityType === "booking" || entityType === "outside_vanta" ? ["completed", "cancelled"].includes(businessState)
      : entityType === "meal_session" ? ["completed", "cancelled"].includes(businessState)
        : entityType === "budget_draft" ? businessState === "draft" : true;
  const removeAllowed = entityType === "customer" ? Number(dependencyData.open_bookings ?? 0) === 0
    : entityType === "booking" || entityType === "outside_vanta" ? ["draft", "completed", "cancelled"].includes(businessState)
      : entityType === "budget_draft" ? businessState === "draft" : true;
  const stateAllowed = action === "archive" ? previewState === "active" && archiveAllowed
    : action === "remove" ? previewState !== "recycle_bin" && previewState !== "permanently_deleted" && removeAllowed
      : action === "restore" ? previewState === "archived" || previewState === "recycle_bin"
        : (previewState === "archived" || previewState === "recycle_bin") && preview?.permanent_delete_eligible === true;
  const actionReady = preview !== null && preview.exists !== false && stateAllowed;
  const protectedReason = typeof preview?.protected_reason === "string" ? preview.protected_reason : "";
  const prompt = action === "archive"
    ? `Archive this ${label}? Its history remains available to the Super Admin.`
    : action === "remove"
      ? "This record will be moved to the Recycle Bin. You can restore it later."
      : action === "restore"
        ? "Restore this record to active lists? Existing history stays linked."
        : "This action permanently removes the selected eligible draft and cannot be undone.";

  if (!allowManage) return null;
  return <>
    <OverflowMenu aria-label={`Actions for ${label}`} iconDescription={`Actions for ${label}`} flipped>
      {viewHref ? <OverflowMenuItem itemText={<span className="record-menu-item"><View size={16} />View</span>} href={viewHref} /> : null}
      {!isRemoved && editHref ? <OverflowMenuItem itemText={<span className="record-menu-item"><Edit size={16} />Edit</span>} href={editHref} /> : null}
      {isRemoved ? <OverflowMenuItem itemText={<span className="record-menu-item"><Undo size={16} />Restore</span>} onClick={() => void chooseAction("restore")} /> : null}
      {!isRemoved && archiveEligible ? <OverflowMenuItem itemText={<span className="record-menu-item"><Archive size={16} />Archive</span>} hasDivider onClick={() => void chooseAction("archive")} /> : null}
      {!isRemoved ? <OverflowMenuItem itemText={<span className="record-menu-item"><TrashCan size={16} />Move to Recycle Bin</span>} onClick={() => void chooseAction("remove")} /> : null}
      {isRemoved && permanentAllowed && permanentDeleteEligible ? <OverflowMenuItem itemText={<span className="record-menu-item"><Delete size={16} />Delete permanently</span>} isDelete dangerDescription="Permanently delete this record" hasDivider onClick={() => void chooseAction("permanent_delete")} /> : null}
    </OverflowMenu>
    <Modal
      open={action !== null}
      danger={action === "permanent_delete"}
      dangerDescription="Permanently delete this eligible record"
      modalHeading={`${actionLabel} ${label}`}
      primaryButtonText={busy ? "Working…" : actionLabel}
      primaryButtonDisabled={busy || !actionReady || reason.trim().length < 3 || (action === "permanent_delete" && confirmation !== "DELETE")}
      secondaryButtonText="Cancel"
      onRequestClose={close}
      onRequestSubmit={() => void submit()}
    >
      <p>{prompt}</p>
      {preview ? <section className="record-action-preview" aria-label="Record dependencies"><h3>Current dependencies</h3>{dependencyLines.length ? <ul>{dependencyLines.map(([key, value]) => <li key={key}>{key.replaceAll("_", " ")}: {String(value)}</li>)}</ul> : <p>No linked dependencies were reported.</p>}{protectedReason ? <p>{protectedReason}</p> : null}</section> : busy ? <p role="status">Checking record status and dependencies…</p> : null}
      {action === "permanent_delete" ? <div className="record-mfa-fields">
        <p>Type <strong>DELETE</strong>, then verify your Super Admin password and current authenticator code. Permanent deletion is limited to records with no protected dependencies.</p>
        <TextInput id={`record-delete-confirm-${entityId}`} labelText="Type DELETE to confirm" value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} />
        <TextInput id={`record-owner-password-${entityId}`} type="password" labelText="Super Admin password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} autoComplete="current-password" />
        <TextInput id={`record-owner-code-${entityId}`} labelText="Authenticator code" value={code} onChange={(event) => setCode(event.currentTarget.value)} inputMode="numeric" autoComplete="one-time-code" />
      </div> : null}
      <TextArea id={`record-action-reason-${entityId}`} labelText="Reason" value={reason} onChange={(event) => setReason(event.currentTarget.value)} maxCount={500} enableCounter />
      {message ? <InlineNotification kind={messageKind} lowContrast hideCloseButton title={messageKind === "success" ? "Record updated" : "Action needs attention"} subtitle={message} /> : null}
    </Modal>
  </>;
}
