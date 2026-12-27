"use client";

import { useState } from "react";
import { Button, InlineNotification, TextArea, TextInput } from "@carbon/react";
import { adjustSupplierExpenseAmount } from "./actions";

export function ExpenseAdjustmentForm({ expenseId, amount, postingEnabled = false }: { expenseId: string; amount: string; postingEnabled?: boolean }) {
  const [newAmount, setNewAmount] = useState(amount); const [reason, setReason] = useState(""); const [message, setMessage] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [requestKey, setRequestKey] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); const key = requestKey || crypto.randomUUID(); if (!requestKey) setRequestKey(key); try { const result = await adjustSupplierExpenseAmount({ expenseId, newAmount, reason }, key); setOk(result.ok); setMessage(result.message); if (result.ok) window.location.reload(); } catch { setOk(false); setMessage("The correction could not be confirmed. Check expense history before retrying."); } finally { setBusy(false); } }
  return <form className="finance-form" onSubmit={(event) => void submit(event)}>{message ? <InlineNotification kind={ok ? "success" : "error"} lowContrast hideCloseButton title={ok ? "Expense revised" : "Adjustment not recorded"} subtitle={message} /> : null}
    <div className="finance-form-grid"><TextInput id={`expense-adjust-amount-${expenseId}`} labelText="Corrected amount" inputMode="decimal" value={newAmount} onChange={(event) => setNewAmount(event.target.value)} required /><TextArea id={`expense-adjust-reason-${expenseId}`} labelText="Correction reason" value={reason} onChange={(event) => setReason(event.target.value)} required /></div>
    <Button type="submit" kind="tertiary" disabled={busy || !postingEnabled}>{busy ? "Saving correction…" : "Record audited amount correction"}</Button>
  </form>;
}
