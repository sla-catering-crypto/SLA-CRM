"use client";

import { useState } from "react";
import { Button, InlineNotification, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { recordOwnerMovement, saveAccountReconciliation, transferFunds } from "./actions";

type Account = { id: string; account_name: string; account_type: "cash" | "bank"; active: boolean };
type UpiAccount = { id: string; display_name: string; upi_id: string; bank_account_id: string; active: boolean };
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const timeNow = () => new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });

function Notice({ message, saved }: { message: string; saved: boolean }) { return message ? <InlineNotification kind={saved ? "success" : "error"} lowContrast hideCloseButton title={saved ? "Transaction recorded" : "Transaction was not recorded"} subtitle={message} /> : null; }

export function OwnerMovementForm({ accounts, upiAccounts, initialKind = "contribution", postingEnabled = false }: { accounts: Account[]; upiAccounts: UpiAccount[]; initialKind?: "contribution" | "withdrawal"; postingEnabled?: boolean }) {
  const [value, setValue] = useState({ kind: initialKind, amount: "", accountId: "", paymentMethod: "cash", upiAccountId: "", transferMethod: "", transactionDate: today(), transactionTime: timeNow(), reference: "", purpose: "", notes: "" });
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [requestKey, setRequestKey] = useState(""); const [saved, setSaved] = useState(false);
  const matched = accounts.filter((account) => account.active && account.account_type === (value.paymentMethod === "cash" ? "cash" : "bank"));
  const linkedUpi = upiAccounts.filter((upi) => upi.active && upi.bank_account_id === value.accountId);
  const set = (key: keyof typeof value, next: string) => setValue((current) => ({ ...current, [key]: next }));
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setMessage(""); const key = requestKey || crypto.randomUUID(); if (!requestKey) setRequestKey(key); try { const result = await recordOwnerMovement(value, key); setSaved(result.ok); setMessage(result.message); } catch { setSaved(false); setMessage("The request could not be confirmed. Check the transaction history before retrying."); } finally { setBusy(false); } }
  return <form className="finance-form" onSubmit={(event) => void submit(event)}>
    <Notice message={message} saved={saved} /><div className="finance-form-grid">
      <Select id="owner-kind" labelText="Transaction type" value={value.kind} onChange={(event) => set("kind", event.target.value)}><SelectItem value="contribution" text="Owner added money" /><SelectItem value="withdrawal" text="Owner withdrew money" /></Select>
      <TextInput id="owner-amount" labelText="Amount" inputMode="decimal" value={value.amount} onChange={(event) => set("amount", event.target.value)} required />
      <Select id="owner-method" labelText="Payment method" value={value.paymentMethod} onChange={(event) => setValue((current) => ({ ...current, paymentMethod: event.target.value, accountId: "", upiAccountId: "", transferMethod: "" }))}><SelectItem value="cash" text="Cash" /><SelectItem value="upi" text="UPI" /><SelectItem value="bank_transfer" text="Bank transfer" /></Select>
      <Select id="owner-account" labelText="Account" value={value.accountId} onChange={(event) => setValue((current) => ({ ...current, accountId: event.target.value, upiAccountId: "" }))}><SelectItem value="" text="Choose account" />{matched.map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}</Select>
      <TextInput id="owner-date" type="date" labelText="Transaction date" value={value.transactionDate} onChange={(event) => set("transactionDate", event.target.value)} required />
      <TextInput id="owner-time" type="time" labelText="Transaction time" value={value.transactionTime} onChange={(event) => set("transactionTime", event.target.value)} required />
      {value.paymentMethod === "upi" ? <Select id="owner-upi-account" labelText="Linked UPI account" value={value.upiAccountId} onChange={(event) => set("upiAccountId", event.target.value)}><SelectItem value="" text="Choose linked UPI account" />{linkedUpi.map((upi) => <SelectItem key={upi.id} value={upi.id} text={`${upi.display_name} · ${upi.upi_id}`} />)}</Select> : null}
      {value.paymentMethod === "bank_transfer" ? <Select id="owner-transfer-method" labelText="Bank transfer type" value={value.transferMethod} onChange={(event) => set("transferMethod", event.target.value)}><SelectItem value="" text="Choose transfer type" />{[["neft", "NEFT"], ["rtgs", "RTGS"], ["imps", "IMPS"], ["internal_bank_transfer", "Internal bank transfer"], ["other", "Other"]].map(([code, label]) => <SelectItem key={code} value={code} text={label} />)}</Select> : null}
      {value.paymentMethod !== "cash" ? <TextInput id="owner-reference" labelText="Reference" value={value.reference} onChange={(event) => set("reference", event.target.value)} /> : null}
      <TextInput id="owner-purpose" labelText="Purpose" value={value.purpose} onChange={(event) => set("purpose", event.target.value)} required />
      <TextArea id="owner-notes" labelText="Notes" value={value.notes} onChange={(event) => set("notes", event.target.value)} />
    </div><Button type="submit" disabled={busy || saved || !accounts.length || !postingEnabled}>{busy ? "Posting…" : saved ? "Transaction recorded" : "Record owner transaction"}</Button>
  </form>;
}

export function TransferForm({ accounts, postingEnabled = false }: { accounts: Account[]; postingEnabled?: boolean }) {
  const [value, setValue] = useState({ sourceAccountId: "", destinationAccountId: "", amount: "", transactionDate: today(), transactionTime: timeNow(), reference: "", notes: "" });
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [requestKey, setRequestKey] = useState(""); const [saved, setSaved] = useState(false);
  const set = (key: keyof typeof value, next: string) => setValue((current) => ({ ...current, [key]: next }));
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setMessage(""); const key = requestKey || crypto.randomUUID(); if (!requestKey) setRequestKey(key); try { const result = await transferFunds(value, key); setSaved(result.ok); setMessage(result.message); } catch { setSaved(false); setMessage("The request could not be confirmed. Check the transaction history before retrying."); } finally { setBusy(false); } }
  return <form className="finance-form" onSubmit={(event) => void submit(event)}><Notice message={message} saved={saved} /><div className="finance-form-grid">
    <Select id="transfer-source" labelText="Source account" value={value.sourceAccountId} onChange={(event) => set("sourceAccountId", event.target.value)}><SelectItem value="" text="Choose source" />{accounts.filter((account) => account.active).map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}</Select>
    <Select id="transfer-destination" labelText="Destination account" value={value.destinationAccountId} onChange={(event) => set("destinationAccountId", event.target.value)}><SelectItem value="" text="Choose destination" />{accounts.filter((account) => account.active && account.id !== value.sourceAccountId).map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}</Select>
    <TextInput id="transfer-amount" labelText="Amount" inputMode="decimal" value={value.amount} onChange={(event) => set("amount", event.target.value)} required />
    <TextInput id="transfer-date" type="date" labelText="Transfer date" value={value.transactionDate} onChange={(event) => set("transactionDate", event.target.value)} required />
    <TextInput id="transfer-time" type="time" labelText="Transfer time" value={value.transactionTime} onChange={(event) => set("transactionTime", event.target.value)} required />
    <TextInput id="transfer-reference" labelText="Reference" value={value.reference} onChange={(event) => set("reference", event.target.value)} />
    <TextArea id="transfer-notes" labelText="Notes" value={value.notes} onChange={(event) => set("notes", event.target.value)} />
  </div><p>Transfers create a paired outgoing and incoming movement. They do not change consolidated funds or profit.</p><Button type="submit" disabled={busy || saved || !postingEnabled}>{busy ? "Posting…" : saved ? "Transfer recorded" : "Transfer funds"}</Button></form>;
}

export function ReconciliationForm({ accounts }: { accounts: Account[] }) {
  const [value, setValue] = useState({ accountId: "", asOfDate: today(), actualBalance: "", notes: "" });
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [requestKey, setRequestKey] = useState(""); const [saved, setSaved] = useState(false);
  const set = (key: keyof typeof value, next: string) => setValue((current) => ({ ...current, [key]: next }));
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setMessage(""); const key = requestKey || crypto.randomUUID(); if (!requestKey) setRequestKey(key); try { const result = await saveAccountReconciliation(value, key); setSaved(result.ok); setMessage(result.message); } catch { setSaved(false); setMessage("The request could not be confirmed. Check the reconciliation history before retrying."); } finally { setBusy(false); } }
  return <form className="finance-form" onSubmit={(event) => void submit(event)}><Notice message={message} saved={saved} /><div className="finance-form-grid">
    <Select id="reconcile-account" labelText="Account" value={value.accountId} onChange={(event) => set("accountId", event.target.value)}><SelectItem value="" text="Choose account" />{accounts.filter((account) => account.active).map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}</Select>
    <TextInput id="reconcile-date" type="date" labelText="Statement or count date" value={value.asOfDate} onChange={(event) => set("asOfDate", event.target.value)} required />
    <TextInput id="reconcile-balance" labelText="Actual counted or statement balance" inputMode="decimal" value={value.actualBalance} onChange={(event) => set("actualBalance", event.target.value)} required />
    <TextArea id="reconcile-notes" labelText="Notes and difference explanation" value={value.notes} onChange={(event) => set("notes", event.target.value)} />
  </div><p>A reconciliation records the difference. It never posts a balance adjustment.</p><Button type="submit" disabled={busy || saved}>{busy ? "Saving…" : saved ? "Reconciliation recorded" : "Record reconciliation"}</Button></form>;
}
