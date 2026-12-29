"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, FileUploader, InlineNotification, Modal, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { recordBookingPayment } from "./actions";
import type { ReceivingAccount, UpiPaymentAccount } from "@/features/settings/policy-types";

function todayInIndia() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function timeInIndia() {
  return new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
}

async function validProof(file: File) {
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return (file.type === "image/png" && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value))
    || (file.type === "image/jpeg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (file.type === "image/webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP");
}

function readableAccount(account: ReceivingAccount) {
  return account.account_type === "bank"
    ? `${account.bank_name ?? "Bank"} — ${account.account_nickname || account.account_name} — ${account.masked_account_number || "account number hidden"}`
    : account.account_nickname || account.account_name;
}

export function RecordPaymentDialog({ bookingId, accounts, upiAccounts, allowedMethods }: {
  bookingId: string;
  accounts: ReceivingAccount[];
  upiAccounts: UpiPaymentAccount[];
  allowedMethods: string[];
}) {
  const router = useRouter();
  const request = useRef({ key: "", fingerprint: "" });
  const stagedProof = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "upi" | "bank_transfer" | "">("");
  const [accountId, setAccountId] = useState("");
  const [upiAccountId, setUpiAccountId] = useState("");
  const [date, setDate] = useState(todayInIndia());
  const [time, setTime] = useState(timeInIndia());
  const [reference, setReference] = useState("");
  const [senderName, setSenderName] = useState("");
  const [transferMethod, setTransferMethod] = useState<"" | "neft" | "rtgs" | "imps" | "internal_bank_transfer" | "other">("");
  const [proofPath, setProofPath] = useState("");
  const [proofMessage, setProofMessage] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const matchingAccounts = method === "cash" ? accounts.filter((account) => account.account_type === "cash")
    : method === "upi" || method === "bank_transfer" ? accounts.filter((account) => account.account_type === "bank") : accounts;
  const selectedUpi = upiAccounts.find((upi) => upi.id === upiAccountId);
  const selectedBank = accounts.find((account) => account.id === (method === "upi" ? selectedUpi?.bank_account_id : accountId));

  const uploadProof = async (file?: File) => {
    if (!file) return;
    if (!await validProof(file)) { setProofMessage("Choose a PNG, JPEG or WebP image no larger than 5 MB."); return; }
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("kind", "proofs");
      const response = await fetch("/api/payment-artifacts", { method: "POST", body });
      const result: unknown = await response.json();
      if (!response.ok || typeof result !== "object" || result === null || !("path" in result) || typeof result.path !== "string") {
        setProofMessage(typeof result === "object" && result !== null && "message" in result && typeof result.message === "string" ? result.message : "Screenshot upload failed. You can retry or record the payment without it.");
        return;
      }
      const path = result.path;
      const old = stagedProof.current;
      stagedProof.current = path;
      setProofPath(path);
      if (old) void createSupabaseBrowserClient().storage.from("payment-artifacts").remove([old]);
      setProofMessage("Screenshot uploaded privately. It does not verify the payment.");
    } catch { setProofMessage("Screenshot upload failed. You can retry or record the payment without it."); }
  };

  const removeProof = async () => {
    const path = stagedProof.current;
    stagedProof.current = null;
    setProofPath("");
    setProofMessage("");
    if (path) {
      try { await createSupabaseBrowserClient().storage.from("payment-artifacts").remove([path]); } catch { setProofMessage("Screenshot removal is pending private-storage cleanup."); }
    }
  };

  const submit = async () => {
    setBusy(true);
    const values = { bookingId, amount, method, accountId, upiAccountId, date, time, reference, senderName, transferMethod, proofPath, notes };
    const fingerprint = JSON.stringify(values);
    if (request.current.fingerprint !== fingerprint) request.current = { key: crypto.randomUUID(), fingerprint };
    try {
      const result = await recordBookingPayment(values, request.current.key);
      setMessage(result.message); setFailed(!result.ok);
      if (result.ok) { stagedProof.current = null; router.refresh(); }
    } catch { setFailed(true); setMessage("The payment could not be confirmed. Your entries are retained; check payment history before retrying."); }
    finally { setBusy(false); }
  };

  return <>
    <Button kind="tertiary" onClick={() => { setMessage(""); setOpen(true); }}>Record payment</Button>
    <Modal open={open} modalHeading="Record booking payment" modalLabel="Customer payment" primaryButtonText={busy ? "Recording…" : "Record payment"} primaryButtonDisabled={busy} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Payment not recorded" : "Payment recorded"} subtitle={message} /> : null}
      <div className="booking-fields">
        <TextInput id="payment-amount" labelText="Payment amount (INR)" inputMode="decimal" type="number" min={0.01} step={0.01} value={amount} onChange={(event) => setAmount(event.currentTarget.value)} />
        <Select id="payment-method" labelText="Payment method" value={method} onChange={(event) => {
          const value = event.currentTarget.value as typeof method;
          setMethod(value);
          const defaultAccount = accounts.find((account) => account.account_type === (value === "cash" ? "cash" : "bank") && account.is_default);
          const defaultUpi = value === "upi" ? upiAccounts.find((upi) => upi.is_default) : undefined;
          setAccountId(defaultUpi?.bank_account_id ?? defaultAccount?.id ?? "");
          setUpiAccountId(defaultUpi?.id ?? "");
        }}>
          <SelectItem value="" text="Choose method" /><SelectItem value="cash" text="Cash" disabled={!allowedMethods.includes("cash")} />
          <SelectItem value="upi" text="UPI" disabled={!allowedMethods.includes("upi")} /><SelectItem value="bank_transfer" text="Bank transfer" disabled={!allowedMethods.includes("bank_transfer")} />
        </Select>
        {method === "upi" ? <>
          <Select id="payment-upi-id" labelText="Receiving UPI ID" value={upiAccountId} onChange={(event) => {
            const value = event.currentTarget.value;
            setUpiAccountId(value);
            setAccountId(upiAccounts.find((upi) => upi.id === value)?.bank_account_id ?? "");
          }}><SelectItem value="" text="Choose UPI ID" />{upiAccounts.map((upi) => <SelectItem key={upi.id} value={upi.id} text={`${upi.display_name} — ${upi.upi_id}`} />)}</Select>
          <TextInput id="payment-linked-bank" labelText="Linked bank account" value={selectedBank ? readableAccount(selectedBank) : ""} readOnly />
          {!upiAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No UPI account configured" subtitle="Add a UPI ID linked to an active bank account in Settings → Payment Accounts." /> : null}
        </> : <>
          <Select id="payment-account" labelText="Receiving account" value={accountId} onChange={(event) => setAccountId(event.currentTarget.value)}>
            <SelectItem value="" text="Choose account" />{matchingAccounts.map((account) => <SelectItem key={account.id} value={account.id} text={readableAccount(account)} />)}
          </Select>
          {method === "bank_transfer" ? <>
            <TextInput id="payment-account-holder" labelText="Account holder" value={selectedBank?.account_holder_name ?? ""} readOnly />
            <TextInput id="payment-account-number" labelText="Account number" value={selectedBank?.masked_account_number ?? ""} readOnly />
            <Select id="payment-transfer-method" labelText="Transfer method" value={transferMethod} onChange={(event) => setTransferMethod(event.currentTarget.value as typeof transferMethod)}>
              <SelectItem value="" text="Choose transfer method" /><SelectItem value="neft" text="NEFT" /><SelectItem value="rtgs" text="RTGS" />
              <SelectItem value="imps" text="IMPS" /><SelectItem value="internal_bank_transfer" text="Internal bank transfer" /><SelectItem value="other" text="Other" />
            </Select>
          </> : null}
        </>}
        {(method === "upi" || method === "bank_transfer") ? <>
          <TextInput id="payment-reference" labelText={method === "upi" ? "Transaction ID / UTR" : "Reference number / UTR"} value={reference} onChange={(event) => setReference(event.currentTarget.value)} />
          <TextInput id="payment-sender" labelText="Sender name (optional)" value={senderName} onChange={(event) => setSenderName(event.currentTarget.value)} />
          <FileUploader accept={["image/png", "image/jpeg", "image/webp"]} buttonLabel="Choose payment screenshot" labelTitle="Payment screenshot (optional)" labelDescription="Private storage · PNG, JPEG or WebP · maximum 5 MB" filenameStatus="complete" maxFileSize={5 * 1024 * 1024} onAddFiles={(_event, content) => { void uploadProof(content.addedFiles[0]); }} />
          {proofPath ? <Button type="button" kind="ghost" size="sm" onClick={() => void removeProof()}>Remove screenshot</Button> : null}
          {proofMessage ? <p role="status">{proofMessage}</p> : null}
        </> : null}
        <TextInput id="payment-date" labelText="Payment date" type="date" value={date} onChange={(event) => setDate(event.currentTarget.value)} />
        <TextInput id="payment-time" labelText="Payment time" type="time" value={time} onChange={(event) => setTime(event.currentTarget.value)} />
        <TextArea id="payment-notes" labelText="Notes (optional)" rows={2} value={notes} onChange={(event) => setNotes(event.currentTarget.value)} />
      </div>
      {method && !matchingAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title={`No ${method === "cash" ? "cash" : "bank"} account configured`} subtitle="Add the receiving account in Settings → Payment Accounts before recording this payment." /> : null}
      <p>UPI receipts post once to the linked bank account. A screenshot does not verify a payment.</p>
    </Modal>
  </>;
}
