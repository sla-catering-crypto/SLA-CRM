"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, InlineNotification, Modal, Select, SelectItem, Tag, TextArea, TextInput } from "@carbon/react";
import { calculateRefundDue } from "@/lib/money/booking";
import { formatINR } from "@/lib/format/india";
import type { ReceivingAccount } from "@/features/settings/policy-types";
import { cancelBooking, completeBookingSession, reverseBookingMovement } from "./actions";

function todayInIndia() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export function CancellationDialog({ bookingId, revision, netCollected, completedSessionCharges, accounts, allowedMethods }: {
  bookingId: string;
  revision: number;
  netCollected: string;
  completedSessionCharges: string;
  accounts: ReceivingAccount[];
  allowedMethods: string[];
}) {
  const router = useRouter();
  const request = useRef({ key: "", fingerprint: "" });
  const [open, setOpen] = useState(false);
  const [retained, setRetained] = useState(completedSessionCharges);
  const [cancellationDate, setCancellationDate] = useState(todayInIndia());
  const [reason, setReason] = useState("");
  const [refundMethod, setRefundMethod] = useState<"" | "cash" | "upi" | "bank_transfer">("");
  const [refundAccount, setRefundAccount] = useState("");
  const [refundDate, setRefundDate] = useState(todayInIndia());
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  let refundDue = "0.00";
  try { refundDue = calculateRefundDue(netCollected, retained); } catch { refundDue = "0.00"; }
  const matchingAccounts = refundMethod === "cash" ? accounts.filter((account) => account.account_type === "cash")
    : refundMethod === "upi" || refundMethod === "bank_transfer" ? accounts.filter((account) => account.account_type === "bank") : accounts;

  const submit = async () => {
    setBusy(true);
    const values = { bookingId, revision, retainedCharge: retained, cancellationDate, reason, refundMethod, refundAccountId: refundAccount, refundDate, reference, notes };
    const fingerprint = JSON.stringify(values);
    if (request.current.fingerprint !== fingerprint) request.current = { key: crypto.randomUUID(), fingerprint };
    try {
      const result = await cancelBooking(values, request.current.key);
      setMessage(result.message); setFailed(!result.ok);
      if (result.ok) router.refresh();
    } catch { setFailed(true); setMessage("Cancellation could not be confirmed. Your entries are retained; check booking history before retrying."); }
    finally { setBusy(false); }
  };

  return <>
    <Button kind="danger--tertiary" onClick={() => { setMessage(""); setOpen(true); }}>Cancel booking</Button>
    <Modal open={open} modalHeading="Approve booking cancellation" modalLabel="Super Admin cancellation approval" primaryButtonText={busy ? "Saving…" : "Approve cancellation"} primaryButtonDisabled={busy} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Cancellation not saved" : "Cancellation saved"} subtitle={message} /> : null}
      <p>Cancellation is reviewed case by case. Completed meal session charges are protected and the Super Admin must approve any retained amount.</p>
      <div className="session-fields">
        <TextInput id="cancel-date" type="date" labelText="Cancellation date" value={cancellationDate} onChange={(event) => setCancellationDate(event.currentTarget.value)} />
        <TextInput id="cancel-collected" labelText="Net amount collected (INR)" value={netCollected} readOnly />
        <TextInput id="cancel-completed-charge" labelText="Completed session charges (INR)" value={completedSessionCharges} readOnly />
        <TextInput id="cancel-retained-charge" type="number" min={completedSessionCharges} step={0.01} labelText="Approved retained charge (INR)" value={retained} onChange={(event) => setRetained(event.currentTarget.value)} />
        <TextInput id="cancel-refund-amount" labelText="Refund due (INR)" value={refundDue} readOnly />
        {refundDue !== "0.00" ? <Tag type="red">Refund Due</Tag> : null}
        {refundDue !== "0.00" ? <>
          <Select id="cancel-refund-method" labelText="Refund method" value={refundMethod} onChange={(event) => { setRefundMethod(event.currentTarget.value as typeof refundMethod); setRefundAccount(""); }}>
            <SelectItem value="" text="Choose refund method" /><SelectItem value="cash" text="Cash" disabled={!allowedMethods.includes("cash")} /><SelectItem value="upi" text="UPI" disabled={!allowedMethods.includes("upi")} /><SelectItem value="bank_transfer" text="Bank transfer" disabled={!allowedMethods.includes("bank_transfer")} />
          </Select>
          <Select id="cancel-refund-account" labelText="Paying account" value={refundAccount} onChange={(event) => setRefundAccount(event.currentTarget.value)}>
            <SelectItem value="" text="Choose account" />{matchingAccounts.map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}
          </Select>
          <TextInput id="cancel-refund-date" type="date" labelText="Refund date" value={refundDate} onChange={(event) => setRefundDate(event.currentTarget.value)} />
          <TextInput id="cancel-refund-reference" labelText="Refund reference (optional)" value={reference} onChange={(event) => setReference(event.currentTarget.value)} />
        </> : null}
        <TextArea id="cancel-reason" labelText="Cancellation reason" value={reason} onChange={(event) => setReason(event.currentTarget.value)} rows={3} />
        <TextArea id="cancel-notes" labelText="Remarks (optional)" value={notes} onChange={(event) => setNotes(event.currentTarget.value)} rows={2} />
      </div>
      {refundDue !== "0.00" && !matchingAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No matching refund account" subtitle="Add the correct Cash or Bank account in Settings → Business Policies." /> : null}
    </Modal>
  </>;
}

export function ReverseMovementDialog({ bookingId, movementId, transactionCode, amount }: { bookingId: string; movementId: string; transactionCode: string; amount: string }) {
  const router = useRouter();
  const request = useRef({ key: "", fingerprint: "" });
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayInIndia());
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const values = { bookingId, movementId, date, reason };
    const fingerprint = JSON.stringify(values);
    if (request.current.fingerprint !== fingerprint) request.current = { key: crypto.randomUUID(), fingerprint };
    try {
      const result = await reverseBookingMovement(values, request.current.key);
      setMessage(result.message); setFailed(!result.ok);
      if (result.ok) router.refresh();
    } catch { setFailed(true); setMessage("Reversal could not be confirmed. Your entries are retained; check transaction history before retrying."); }
    finally { setBusy(false); }
  };
  return <>
    <Button kind="ghost" size="sm" onClick={() => { setMessage(""); setOpen(true); }}>Reverse</Button>
    <Modal open={open} modalHeading={`Reverse ${transactionCode}`} modalLabel="Linked financial reversal" primaryButtonText={busy ? "Saving…" : "Record reversal"} primaryButtonDisabled={busy} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Reversal not recorded" : "Reversal recorded"} subtitle={message} /> : null}
      <p>The original transaction remains unchanged. A linked reversal for {formatINR(amount)} will offset its ledger effect on the selected date.</p>
      <p><strong>Original movement:</strong> {transactionCode} · {formatINR(amount)}</p>
      <TextInput id={`reverse-date-${movementId}`} type="date" labelText="Reversal date" value={date} onChange={(event) => setDate(event.currentTarget.value)} />
      <TextArea id={`reverse-reason-${movementId}`} labelText="Reason" value={reason} onChange={(event) => setReason(event.currentTarget.value)} rows={3} />
    </Modal>
  </>;
}

export function CompleteSessionButton({ bookingId, sessionId, revision, sessionName }: { bookingId: string; sessionId: string; revision: number; sessionName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const result = await completeBookingSession({ bookingId, sessionId, revision }, crypto.randomUUID());
      setMessage(result.message); setFailed(!result.ok);
      if (result.ok) { setOpen(false); router.refresh(); }
    } catch { setFailed(true); setMessage("Session completion could not be confirmed. Check its status before retrying."); }
    finally { setBusy(false); }
  };
  return <>
    <Button kind="tertiary" size="sm" onClick={() => setOpen(true)}>Complete session</Button>
    <Modal open={open} modalHeading={`Complete ${sessionName}?`} modalLabel="Meal session completion" primaryButtonText={busy ? "Saving…" : "Mark complete"} primaryButtonDisabled={busy} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Session not completed" : "Session completed"} subtitle={message} /> : null}
      <p>Completion is recorded with the current session revision. The original pricing snapshot remains attached to the booking.</p>
    </Modal>
  </>;
}
