"use client";

import { useRef, useState } from "react";
import { Button, FileUploader, InlineNotification, Modal, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import type { ReceivingAccount } from "@/features/settings/policy-types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatINR } from "@/lib/format/india";
import { adjustStaffWage, confirmStaffWageIncurred, recordStaffSalaryPayment, reverseStaffSalaryPayment } from "./actions";

function todayInIndia() { return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); }
function timeInIndia() { return new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }); }
function readableAccount(account: ReceivingAccount) {
  return account.account_type === "bank"
    ? `${account.bank_name ?? "Bank"} — ${account.account_nickname || account.account_name} — ${account.masked_account_number || "account number hidden"}`
    : account.account_nickname || account.account_name;
}
async function validProof(file: File) {
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return (file.type === "image/png" && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value))
    || (file.type === "image/jpeg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (file.type === "image/webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP");
}

export function StaffPaymentDialog({ target, accounts, enabled }: {
  target: { assignmentId: string; workerName: string; eventCode: string; agreedSalary: string; paid: string; pending: string };
  accounts: ReceivingAccount[];
  enabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(target.pending);
  const [method, setMethod] = useState<"cash" | "upi" | "bank_transfer" | "">("");
  const [accountId, setAccountId] = useState("");
  const [date, setDate] = useState(todayInIndia());
  const [time, setTime] = useState(timeInIndia());
  const [reference, setReference] = useState("");
  const [transferMethod, setTransferMethod] = useState("");
  const [recipientUpiId, setRecipientUpiId] = useState("");
  const [recipientDetails, setRecipientDetails] = useState("");
  const [proofPath, setProofPath] = useState("");
  const [proofNotice, setProofNotice] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const stagedPath = useRef("");
  const request = useRef({ fingerprint: "", key: "" });
  const matchingAccounts = accounts.filter((account) => account.account_type === (method === "cash" ? "cash" : "bank"));

  const uploadProof = async (file?: File) => {
    if (!file) return;
    if (!await validProof(file)) { setProofNotice("Choose a genuine PNG, JPEG or WebP image no larger than 5 MB."); return; }
    try {
      const body = new FormData(); body.set("file", file); body.set("kind", "proofs");
      const response = await fetch("/api/payment-artifacts", { method: "POST", body });
      const result: unknown = await response.json();
      if (!response.ok || typeof result !== "object" || result === null || !("path" in result) || typeof result.path !== "string") {
        setProofNotice("Private payment proof upload failed. Retry or record without an attachment."); return;
      }
      const previous = stagedPath.current; stagedPath.current = result.path; setProofPath(result.path);
      if (previous) void createSupabaseBrowserClient().storage.from("payment-artifacts").remove([previous]);
      setProofNotice("Proof is stored privately. It does not verify that funds moved.");
    } catch { setProofNotice("Private payment proof upload failed. Retry or record without an attachment."); }
  };

  const submit = async () => {
    const values = { assignmentId: target.assignmentId, amount, paymentMethod: method, accountId, transactionDate: date,
      transactionTime: time, reference, transferMethod, recipientUpiId, recipientDetails, proofPath, notes };
    const fingerprint = JSON.stringify(values);
    if (request.current.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    try {
      const result = await recordStaffSalaryPayment(values, request.current.key);
      setMessage(result.message); setFailed(!result.ok);
      if (result.ok) setOpen(false);
    } catch {
      setFailed(true); setMessage("The salary payment could not be confirmed. Check the worker's payment history before retrying.");
    } finally { setBusy(false); }
  };

  return <>
    <Button size="sm" disabled={!enabled || target.pending === "0.00"} onClick={() => { setAmount(target.pending); setOpen(true); }}>Record salary payment</Button>
    <Modal open={open} modalHeading="Record salary payment" primaryButtonText="Record payment" secondaryButtonText="Cancel" primaryButtonDisabled={busy || !enabled} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {!enabled ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Salary payment is locked" subtitle="Hosted Phase 3.14 verification and the Phase 4 posting gate must pass first." /> : null}
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Payment not recorded" : "Payment recorded"} subtitle={message} /> : null}
      <p>{target.workerName} · {target.eventCode}</p>
      <dl className="staff-payment-summary"><div><dt>Agreed salary</dt><dd>{formatINR(target.agreedSalary)}</dd></div><div><dt>Previously paid</dt><dd>{formatINR(target.paid)}</dd></div><div><dt>Remaining</dt><dd>{formatINR(target.pending)}</dd></div></dl>
      <div className="booking-fields">
        <TextInput id="staff-payment-amount" labelText="New payment amount (INR)" type="number" min={0.01} step={0.01} inputMode="decimal" value={amount} onChange={(event) => setAmount(event.currentTarget.value)} />
        <Select id="staff-payment-method" labelText="Payment method" value={method} onChange={(event) => {
          const next = event.currentTarget.value as typeof method; setMethod(next);
          const defaultAccount = accounts.find((account) => account.active && account.account_type === (next === "cash" ? "cash" : "bank") && account.is_default);
          setAccountId(defaultAccount?.id ?? "");
        }}>
          <SelectItem value="" text="Choose method" /><SelectItem value="cash" text="Cash" /><SelectItem value="upi" text="UPI" /><SelectItem value="bank_transfer" text="Bank transfer" />
        </Select>
        {method ? <Select id="staff-paying-account" labelText="Paying account" value={accountId} onChange={(event) => setAccountId(event.currentTarget.value)}>
          <SelectItem value="" text="Choose account" />{matchingAccounts.filter((account) => account.active).map((account) => <SelectItem key={account.id} value={account.id} text={readableAccount(account)} />)}
        </Select> : null}
        {method === "upi" ? <>
          <TextInput id="staff-recipient-upi" labelText="Worker UPI ID (optional)" value={recipientUpiId} onChange={(event) => setRecipientUpiId(event.currentTarget.value)} />
          <TextInput id="staff-payment-reference" labelText="UPI transaction reference" value={reference} onChange={(event) => setReference(event.currentTarget.value)} />
        </> : null}
        {method === "bank_transfer" ? <>
          <Select id="staff-transfer-method" labelText="Transfer method" value={transferMethod} onChange={(event) => setTransferMethod(event.currentTarget.value)}>
            <SelectItem value="" text="Choose transfer method" /><SelectItem value="neft" text="NEFT" /><SelectItem value="rtgs" text="RTGS" /><SelectItem value="imps" text="IMPS" /><SelectItem value="internal_bank_transfer" text="Internal bank transfer" /><SelectItem value="other" text="Other" />
          </Select>
          <TextInput id="staff-payment-reference" labelText="Transfer reference / UTR" value={reference} onChange={(event) => setReference(event.currentTarget.value)} />
          <TextInput id="staff-recipient-details" labelText="Recipient details (optional)" value={recipientDetails} onChange={(event) => setRecipientDetails(event.currentTarget.value)} />
        </> : null}
        <TextInput id="staff-payment-date" labelText="Payment date" type="date" value={date} onChange={(event) => setDate(event.currentTarget.value)} />
        <TextInput id="staff-payment-time" labelText="Payment time" type="time" value={time} onChange={(event) => setTime(event.currentTarget.value)} />
        <FileUploader accept={["image/png", "image/jpeg", "image/webp"]} buttonLabel="Choose proof image" labelTitle="Proof image (optional)" labelDescription="Private storage · PNG, JPEG or WebP · maximum 5 MB" filenameStatus="complete" maxFileSize={5 * 1024 * 1024} onAddFiles={(_event, content) => { void uploadProof(content.addedFiles[0]); }} />
        {proofPath ? <p>Payment proof attached privately.</p> : null}{proofNotice ? <p role="status">{proofNotice}</p> : null}
        <TextArea id="staff-payment-notes" labelText="Notes (optional)" rows={2} value={notes} onChange={(event) => setNotes(event.currentTarget.value)} />
      </div>
    </Modal>
  </>;
}

export function ReverseSalaryPaymentDialog({ movementId, transactionCode, amount, enabled }: { movementId: string; transactionCode: string; amount: string; enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef({ fingerprint: "", key: "" });
  const submit = async () => {
    const fingerprint = `${movementId}:${reason}`;
    if (request.current.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    try {
      const result = await reverseStaffSalaryPayment(movementId, reason, request.current.key);
      setMessage(result.message); setFailed(!result.ok); if (result.ok) setOpen(false);
    } catch { setFailed(true); setMessage("The reversal could not be confirmed. Check the worker's payment history before retrying."); }
    finally { setBusy(false); }
  };
  return <>
    <Button kind="danger--tertiary" size="sm" disabled={!enabled} onClick={() => setOpen(true)}>Reverse</Button>
    <Modal open={open} modalHeading={`Reverse ${transactionCode}`} primaryButtonText="Create linked reversal" secondaryButtonText="Cancel" primaryButtonDisabled={busy || reason.trim().length < 3} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Reversal not recorded" : "Reversal recorded"} subtitle={message} /> : null}
      <p><strong>Original salary payment:</strong> {formatINR(amount)}. The linked reversal offsets this ledger movement and reduces the amount counted as paid wages.</p>
      <TextArea id={`reverse-${movementId}-reason`} labelText="Reason" rows={3} value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
    </Modal>
  </>;
}

export function ConfirmWageIncurredButton({ assignmentId, enabled }: { assignmentId: string; enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef({ reason: "", key: "" });
  const submit = async () => {
    if (request.current.reason !== reason) request.current = { reason, key: crypto.randomUUID() };
    setBusy(true);
    try {
      const result = await confirmStaffWageIncurred(assignmentId, reason, request.current.key);
      setMessage(result.message); setFailed(!result.ok); if (result.ok) setOpen(false);
    } catch { setFailed(true); setMessage("The wage request could not be confirmed. Check the worker's expense history before retrying."); }
    finally { setBusy(false); }
  };
  return <>
    <Button kind="secondary" size="sm" disabled={!enabled} onClick={() => setOpen(true)}>Confirm work and incur wage</Button>
    <Modal open={open} modalHeading="Confirm work or wage obligation" primaryButtonText="Confirm expense" secondaryButtonText="Cancel" primaryButtonDisabled={busy || !enabled || reason.trim().length < 3} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {!enabled ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Wage posting is locked" subtitle="Phase 3.14 verification and the Phase 4 posting gate are still pending." /> : null}
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Wage not incurred" : "Wage expense recorded"} subtitle={message} /> : null}
      <TextArea id={`incur-wage-${assignmentId}`} labelText="Confirm the work or obligation and enter a reason" rows={3} value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
    </Modal>
  </>;
}

export function AdjustStaffWageDialog({ assignmentId, workerName, currentSalary, enabled }: {
  assignmentId: string;
  workerName: string;
  currentSalary: string;
  enabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [salary, setSalary] = useState(currentSalary);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef({ fingerprint: "", key: "" });
  const submit = async () => {
    const fingerprint = `${assignmentId}:${salary}:${reason}`;
    if (request.current.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    try {
      const result = await adjustStaffWage(assignmentId, salary, reason, request.current.key);
      setMessage(result.message); setFailed(!result.ok); if (result.ok) setOpen(false);
    } catch { setFailed(true); setMessage("The wage adjustment could not be confirmed. Check the worker's wage history before retrying."); }
    finally { setBusy(false); }
  };
  return <>
    <Button kind="tertiary" size="sm" disabled={!enabled} onClick={() => { setSalary(currentSalary); setOpen(true); }}>Adjust agreed wage</Button>
    <Modal open={open} modalHeading={`Adjust wage for ${workerName}`} primaryButtonText="Save audited adjustment" secondaryButtonText="Cancel" primaryButtonDisabled={busy || !enabled || reason.trim().length < 3} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {!enabled ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Wage adjustment is locked" subtitle="Phase 3.14 verification and the Phase 4 posting gate must pass first." /> : null}
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Adjustment not saved" : "Wage adjusted"} subtitle={message} /> : null}
      <p>Current agreed wage: {formatINR(currentSalary)}. Existing salary payments remain in the ledger.</p>
      <TextInput id={`staff-wage-adjust-${assignmentId}`} labelText="New agreed wage (INR)" type="number" min={0.01} step={0.01} inputMode="decimal" value={salary} onChange={(event) => setSalary(event.currentTarget.value)} />
      <TextArea id={`staff-wage-adjust-reason-${assignmentId}`} labelText="Reason for adjustment" rows={3} value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
    </Modal>
  </>;
}

export type StaffPaymentHistoryRow = {
  id: string;
  transactionCode: string;
  date: string;
  amount: string;
  method: string;
  reversed: boolean;
  isReversal: boolean;
};

export function StaffPaymentHistory({ rows, enabled }: { rows: StaffPaymentHistoryRow[]; enabled: boolean }) {
  return <section className="dashboard-section">
    <div className="dashboard-section__heading"><h2>Staff payment history</h2></div>
    {rows.length ? <ul className="staff-payment-history">{rows.map((row) => <li key={row.id}>
      <span>{row.transactionCode} · {row.date} · {formatINR(row.amount)} · {row.method.replaceAll("_", " ")}{row.isReversal ? " · reversal" : ""}</span>
      {!row.isReversal && !row.reversed ? <ReverseSalaryPaymentDialog movementId={row.id} transactionCode={row.transactionCode} amount={row.amount} enabled={enabled} /> : null}
    </li>)}</ul> : <p>No salary payments have been posted.</p>}
  </section>;
}
