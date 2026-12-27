"use client";

import { useState } from "react";
import { Button, InlineNotification, Modal, TextArea } from "@carbon/react";
import { reverseFinanceMovement } from "./actions";

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
export function ReverseMovementControl({ movementId, blocked = false }: { movementId: string; blocked?: boolean }) {
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(""); const [transactionDate, setTransactionDate] = useState(today()); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  async function submit() { setBusy(true); const key = requestKey || crypto.randomUUID(); if (!requestKey) setRequestKey(key); try { const result = await reverseFinanceMovement({ movementId, transactionDate, reason }, key); setMessage(result.message); if (result.ok) setOpen(false); } catch { setMessage("The reversal request could not be confirmed. Check transaction history before retrying."); } finally { setBusy(false); } }
  return <><Button kind="danger--tertiary" disabled={blocked} onClick={() => setOpen(true)}>Reverse movement</Button>
    <Modal open={open} modalHeading="Record linked reversal" primaryButtonText={busy ? "Recording…" : "Record reversal"} secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || reason.trim().length < 3} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      <p>The original transaction stays in history. A separate linked reversal corrects its balance effect.</p><label htmlFor={`reversal-date-${movementId}`}>Reversal date</label><input className="cds--text-input" id={`reversal-date-${movementId}`} type="date" value={transactionDate} onChange={(event) => setTransactionDate(event.target.value)} /><TextArea id={`reversal-reason-${movementId}`} labelText="Reason" value={reason} onChange={(event) => setReason(event.target.value)} />
      {message ? <InlineNotification kind="error" lowContrast hideCloseButton title="Reversal not recorded" subtitle={message} /> : null}
    </Modal>
  </>;
}
