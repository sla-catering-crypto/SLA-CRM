"use client";

import { useState } from "react";
import { Button, InlineNotification, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { recordSupplierPayment } from "./actions";

type Account = { id: string; account_name: string; account_type: "cash" | "bank"; active: boolean };
type UpiAccount = { id: string; display_name: string; upi_id: string; bank_account_id: string; active: boolean };
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const timeNow = () => new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });

export function SupplierPaymentForm({ expenseId, expenseCode, due, accounts, upiAccounts, postingEnabled = false }: { expenseId: string; expenseCode: string; due: string; accounts: Account[]; upiAccounts: UpiAccount[]; postingEnabled?: boolean }) {
  const [value, setValue] = useState({ amount: due, accountId: "", paymentMethod: "cash", upiAccountId: "", transferMethod: "", transactionDate: today(), transactionTime: timeNow(), reference: "", notes: "" });
  const [message, setMessage] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const choices = accounts.filter((account) => account.active && account.account_type === (value.paymentMethod === "cash" ? "cash" : "bank"));
  const linkedUpi = upiAccounts.filter((upi) => upi.active && upi.bank_account_id === value.accountId);
  const set = (key: keyof typeof value, next: string) => setValue((current) => ({ ...current, [key]: next }));
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setMessage(""); const key = requestKey || crypto.randomUUID(); if (!requestKey) setRequestKey(key); try { const result = await recordSupplierPayment({ ...value, expenseId }, key); setOk(result.ok); setMessage(result.message); } catch { setOk(false); setMessage("The payment request could not be confirmed. Check this bill's payment history before retrying."); } finally { setBusy(false); } }
  return <form className="finance-form finance-payment-form" onSubmit={(event) => void submit(event)}>
    {message ? <InlineNotification kind={ok ? "success" : "error"} lowContrast hideCloseButton title={ok ? "Payment recorded" : "Payment not recorded"} subtitle={message} /> : null}
    <p>Bill {expenseCode} · supplier due {due}</p><div className="finance-form-grid">
      <TextInput id={`supplier-pay-${expenseId}`} labelText="Amount" inputMode="decimal" value={value.amount} onChange={(event) => set("amount", event.target.value)} required />
      <Select id={`supplier-method-${expenseId}`} labelText="Payment method" value={value.paymentMethod} onChange={(event) => setValue((current) => ({ ...current, paymentMethod: event.target.value, accountId: "", upiAccountId: "", transferMethod: "" }))}><SelectItem value="cash" text="Cash" /><SelectItem value="upi" text="UPI" /><SelectItem value="bank_transfer" text="Bank transfer" /></Select>
      <Select id={`supplier-account-${expenseId}`} labelText="Paying account" value={value.accountId} onChange={(event) => setValue((current) => ({ ...current, accountId: event.target.value, upiAccountId: "" }))}><SelectItem value="" text="Choose account" />{choices.map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}</Select>
      <TextInput id={`supplier-date-${expenseId}`} type="date" labelText="Payment date" value={value.transactionDate} onChange={(event) => set("transactionDate", event.target.value)} required />
      <TextInput id={`supplier-time-${expenseId}`} type="time" labelText="Payment time" value={value.transactionTime} onChange={(event) => set("transactionTime", event.target.value)} required />
      {value.paymentMethod === "upi" ? <Select id={`supplier-upi-${expenseId}`} labelText="Linked UPI account" value={value.upiAccountId} onChange={(event) => set("upiAccountId", event.target.value)}><SelectItem value="" text="Choose linked UPI account" />{linkedUpi.map((upi) => <SelectItem key={upi.id} value={upi.id} text={`${upi.display_name} · ${upi.upi_id}`} />)}</Select> : null}
      {value.paymentMethod === "bank_transfer" ? <Select id={`supplier-transfer-method-${expenseId}`} labelText="Bank transfer type" value={value.transferMethod} onChange={(event) => set("transferMethod", event.target.value)}><SelectItem value="" text="Choose transfer type" />{[["neft", "NEFT"], ["rtgs", "RTGS"], ["imps", "IMPS"], ["internal_bank_transfer", "Internal bank transfer"], ["other", "Other"]].map(([code, label]) => <SelectItem key={code} value={code} text={label} />)}</Select> : null}
      {value.paymentMethod !== "cash" ? <TextInput id={`supplier-reference-${expenseId}`} labelText="Transaction reference" value={value.reference} onChange={(event) => set("reference", event.target.value)} /> : null}
      <TextArea id={`supplier-notes-${expenseId}`} labelText="Notes" value={value.notes} onChange={(event) => set("notes", event.target.value)} />
    </div><Button type="submit" disabled={busy || ok || !postingEnabled}>{busy ? "Posting…" : ok ? "Payment recorded" : "Record supplier payment"}</Button>
  </form>;
}
