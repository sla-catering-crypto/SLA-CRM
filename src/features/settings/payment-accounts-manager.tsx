"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button, Checkbox, FileUploader, InlineNotification, Modal, Search, Select, SelectItem, Tag, Tabs, Tab, TabList, TabPanel, TabPanels, TextArea, TextInput,
} from "@carbon/react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { getPaymentAccountForEdit, savePaymentAccount, saveUpiPaymentAccount, setDefaultPaymentAccount, setPaymentAccountActive, setUpiPaymentAccountState } from "./payment-account-actions";
import type { PaymentAccountInput, PaymentAccountList, UpiPaymentAccountInput } from "./payment-account-schema";

const emptyAccounts: PaymentAccountList = { accounts: [], upi_accounts: [] };

function emptyCashAccount(): PaymentAccountInput {
  return { accountType: "cash", accountId: "", accountName: "", nickname: "", notes: "", openingBalance: "", openingDate: "", isDefault: false };
}

function emptyBankAccount(): PaymentAccountInput {
  return { accountType: "bank", accountId: "", accountName: "", nickname: "", notes: "", accountHolderName: "", bankName: "", accountNumber: "", confirmAccountNumber: "", ifscCode: "", branchName: "", accountKind: "savings", openingBalance: "", openingDate: "", isDefault: false };
}

function emptyUpiAccount(bankAccountId = ""): UpiPaymentAccountInput {
  return { id: "", upiId: "", accountHolderName: "", application: "other", registeredMobile: "", bankAccountId, qrImagePath: "", displayName: "", isDefault: false, active: true };
}

async function validateImageFile(file: File) {
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const png = file.type === "image/png" && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  const jpeg = file.type === "image/jpeg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = file.type === "image/webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return png || jpeg || webp;
}

export function PaymentAccountsManager({ initialAccounts, initialTab = "cash" }: {
  initialAccounts: PaymentAccountList | null;
  initialTab?: "cash" | "bank" | "upi";
}) {
  const router = useRouter();
  const accounts = initialAccounts ?? emptyAccounts;
  const tabIndex = initialTab === "bank" ? 1 : initialTab === "upi" ? 2 : 0;
  const [query, setQuery] = useState("");
  const [accountEditor, setAccountEditor] = useState<{ input: PaymentAccountInput; openingBalanceRecorded: boolean } | null>(null);
  const [upiEditor, setUpiEditor] = useState<UpiPaymentAccountInput | null>(null);
  const [viewAccount, setViewAccount] = useState<PaymentAccountList["accounts"][number] | null>(null);
  const [viewUpi, setViewUpi] = useState<PaymentAccountList["upi_accounts"][number] | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [busy, setBusy] = useState(false);
  const stagedQrPath = useRef<string | null>(null);

  const publish = (message: string, failed = false) => { setNotice(message); setNoticeError(failed); };
  const filtered = (type: "cash" | "bank") => accounts.accounts.filter((account) => account.account_type === type
    && `${account.account_name} ${account.account_nickname} ${account.bank_name ?? ""} ${account.account_holder_name ?? ""} ${account.masked_account_number}`.toLowerCase().includes(query.trim().toLowerCase()));
  const filteredUpi = accounts.upi_accounts.filter((account) => `${account.display_name} ${account.upi_id} ${account.bank_account_name}`.toLowerCase().includes(query.trim().toLowerCase()));

  const editAccount = async (id: string) => {
    setEditorError("");
    setBusy(true);
    try {
      const result = await getPaymentAccountForEdit(id);
      if (!result.ok || !result.account) { publish(result.message, true); return; }
      const value = result.account;
      if (value.account_type === "bank") {
        setAccountEditor({ input: {
          accountType: "bank", accountId: String(value.id), accountName: String(value.account_name ?? ""), nickname: String(value.account_nickname ?? ""), notes: String(value.notes ?? ""),
          accountHolderName: String(value.account_holder_name ?? ""), bankName: String(value.bank_name ?? ""), accountNumber: String(value.account_number ?? ""), confirmAccountNumber: String(value.account_number ?? ""),
          ifscCode: String(value.ifsc_code ?? ""), branchName: String(value.branch_name ?? ""), accountKind: value.account_kind === "current" ? "current" : "savings", openingBalance: "", openingDate: "", isDefault: Boolean(value.is_default),
        }, openingBalanceRecorded: value.opening_balance_recorded === true });
      } else {
        setAccountEditor({ input: { accountType: "cash", accountId: String(value.id), accountName: String(value.account_name ?? ""), nickname: String(value.account_nickname ?? ""), notes: String(value.notes ?? ""), openingBalance: "", openingDate: "", isDefault: Boolean(value.is_default) }, openingBalanceRecorded: value.opening_balance_recorded === true });
      }
    } catch { publish("Account details could not be loaded. Check the connection and try again.", true); }
    finally { setBusy(false); }
  };

  const changeAccountState = async (id: string, action: "active" | "default", value: boolean) => {
    setBusy(true);
    try {
      const result = action === "active" ? await setPaymentAccountActive(id, value) : await setDefaultPaymentAccount(id, value);
      publish(result.message, !result.ok);
      if (result.ok) router.refresh();
    } catch { publish("Account status could not be confirmed. Refresh the account list before trying again.", true); }
    finally { setBusy(false); }
  };

  const changeUpiState = async (id: string, active: boolean, isDefault: boolean) => {
    setBusy(true);
    try {
      const result = await setUpiPaymentAccountState(id, active, isDefault);
      publish(result.message, !result.ok);
      if (result.ok) router.refresh();
    } catch { publish("UPI account status could not be confirmed. Refresh the account list before trying again.", true); }
    finally { setBusy(false); }
  };

  const stageQr = async (file?: File): Promise<string | null> => {
    if (!file) return null;
    if (!await validateImageFile(file)) { setEditorError("Choose a PNG, JPEG or WebP image no larger than 5 MB."); return null; }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("kind", "upi");
      const response = await fetch("/api/payment-artifacts", { method: "POST", body });
      const result: unknown = await response.json();
      if (!response.ok || typeof result !== "object" || result === null || !("path" in result) || typeof result.path !== "string") {
        const message = typeof result === "object" && result !== null && "message" in result && typeof result.message === "string" ? result.message : "QR image upload failed. Check private Storage configuration and try again.";
        setEditorError(message);
        return null;
      }
      const path = result.path;
      if (stagedQrPath.current && stagedQrPath.current !== path) await createSupabaseBrowserClient().storage.from("payment-artifacts").remove([stagedQrPath.current]);
      stagedQrPath.current = path;
      setUpiEditor((current) => current ? { ...current, qrImagePath: path } : current);
      publish("QR image uploaded privately. It is not a payment confirmation.");
      setEditorError("");
      return path;
    } catch {
      setEditorError("QR image upload failed. Check the private Storage setup and try again.");
      return null;
    } finally { setBusy(false); }
  };

  const discardStagedQr = async () => {
    const path = stagedQrPath.current;
    stagedQrPath.current = null;
    if (!path) return;
    try { await createSupabaseBrowserClient().storage.from("payment-artifacts").remove([path]); } catch { /* orphan cleanup is run by the private-storage maintenance script */ }
  };

  return <div className="payment-accounts-manager">
    {notice ? <InlineNotification kind={noticeError ? "error" : "info"} lowContrast hideCloseButton title={noticeError ? "Account update needs attention" : "Payment accounts"} subtitle={notice} /> : null}
    <div className="payment-accounts-manager__toolbar">
      <Search id="payment-account-search" labelText="Search accounts" placeholder="Search by name, bank or UPI ID" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
    </div>
    <Tabs defaultSelectedIndex={tabIndex}>
      <TabList aria-label="Payment account types"><Tab>Cash Accounts</Tab><Tab>Bank Accounts</Tab><Tab>UPI Accounts</Tab></TabList>
      <TabPanels>
        <TabPanel><AccountList type="cash" accounts={filtered("cash")} busy={busy} onAdd={() => { setEditorError(""); setAccountEditor({ input: emptyCashAccount(), openingBalanceRecorded: false }); }} onView={setViewAccount} onEdit={(account) => void editAccount(account.id)} onActive={(account, active) => void changeAccountState(account.id, "active", active)} onDefault={(account, value) => void changeAccountState(account.id, "default", value)} /></TabPanel>
        <TabPanel><AccountList type="bank" accounts={filtered("bank")} busy={busy} onAdd={() => { setEditorError(""); setAccountEditor({ input: emptyBankAccount(), openingBalanceRecorded: false }); }} onView={setViewAccount} onEdit={(account) => void editAccount(account.id)} onActive={(account, active) => void changeAccountState(account.id, "active", active)} onDefault={(account, value) => void changeAccountState(account.id, "default", value)} /></TabPanel>
        <TabPanel>
          <div className="payment-account-list__heading"><h2>UPI Accounts</h2><Button type="button" onClick={() => { setEditorError(""); setUpiEditor(emptyUpiAccount(accounts.accounts.find((account) => account.account_type === "bank" && account.active)?.id ?? "")); }}>Add UPI Account</Button></div>
          {filteredUpi.length ? <div className="payment-account-list">{filteredUpi.map((upi) => <article className="payment-account-card" key={upi.id}>
            <div className="payment-account-card__heading"><h3>{upi.display_name}</h3><Tag type={upi.active ? "green" : "warm-gray"}>{upi.active ? "Active" : "Inactive"}</Tag>{upi.is_default ? <Tag type="blue">Default</Tag> : null}</div>
            <p>{upi.upi_id} · {upi.application.replaceAll("_", " ")}</p><p>{upi.bank_account_name} · {upi.masked_bank_account_number}</p>
            <div className="payment-account-card__actions"><Button type="button" kind="ghost" size="sm" onClick={() => setViewUpi(upi)}>View</Button><Button type="button" kind="tertiary" size="sm" onClick={() => { setEditorError(""); setUpiEditor({ id: upi.id, upiId: upi.upi_id, accountHolderName: upi.account_holder_name, application: upi.application, registeredMobile: upi.registered_mobile, bankAccountId: upi.bank_account_id, qrImagePath: upi.qr_image_path, displayName: upi.display_name, isDefault: upi.is_default, active: upi.active }); }}>Edit</Button><Button type="button" kind="ghost" size="sm" disabled={busy} onClick={() => void changeUpiState(upi.id, !upi.active, upi.active ? false : upi.is_default)}>{upi.active ? "Deactivate" : "Activate"}</Button><Button type="button" kind="ghost" size="sm" disabled={busy || !upi.active || upi.is_default} onClick={() => void changeUpiState(upi.id, true, true)}>Set default</Button></div>
          </article>)}</div> : <InlineNotification kind="info" lowContrast hideCloseButton title="No UPI account configured" subtitle="Add a UPI ID linked to an active bank account. UPI receipts use that bank account in the shared ledger." />}
        </TabPanel>
      </TabPanels>
    </Tabs>

    {accountEditor ? <AccountEditor initial={accountEditor.input} openingBalanceRecorded={accountEditor.openingBalanceRecorded} errorMessage={editorError} busy={busy} onClose={() => { setEditorError(""); setAccountEditor(null); }} onSave={async (input) => {
      setBusy(true); setEditorError("");
      try {
        const result = await savePaymentAccount(input, crypto.randomUUID());
        publish(result.message, !result.ok);
        if (result.ok) { setAccountEditor(null); router.refresh(); }
        else setEditorError(result.message);
      } catch { setEditorError("Payment account could not be saved. Check your connection and try again."); }
      finally { setBusy(false); }
    }} /> : null}
    {upiEditor ? <UpiEditor initial={upiEditor} bankAccounts={accounts.accounts.filter((account) => account.account_type === "bank" && account.active)} busy={busy} errorMessage={editorError} onClose={() => { void discardStagedQr(); setEditorError(""); setUpiEditor(null); }} onSave={async (input) => {
      setBusy(true); setEditorError("");
      try {
        const result = await saveUpiPaymentAccount(input, crypto.randomUUID());
        publish(result.message, !result.ok);
        if (result.ok) { stagedQrPath.current = null; setUpiEditor(null); router.refresh(); }
        else setEditorError(result.message);
      } catch { setEditorError("UPI account could not be saved. Check your connection and try again."); }
      finally { setBusy(false); }
    }} onUpload={stageQr} /> : null}
    {viewAccount ? <Modal open modalHeading={viewAccount.account_name} modalLabel="Payment account details" passiveModal onRequestClose={() => setViewAccount(null)}>
      <p>{viewAccount.account_type === "cash" ? "Cash account" : `${viewAccount.bank_name} · ${viewAccount.account_kind}`}</p>
      {viewAccount.account_type === "bank" ? <><p>Account holder: {viewAccount.account_holder_name}</p><p>Account number: {viewAccount.masked_account_number}</p><p>IFSC: {viewAccount.ifsc_code}</p><p>Branch: {viewAccount.branch_name}</p></> : null}
      <p>Current ledger balance: ₹{String(viewAccount.current_balance)}</p><p>Opening balance: {viewAccount.opening_balance_recorded ? `₹${String(viewAccount.opening_balance)}` : "Not recorded"}</p><p>Account ID: {viewAccount.id}</p>
    </Modal> : null}
    {viewUpi ? <Modal open modalHeading={viewUpi.display_name} modalLabel="UPI account details" passiveModal onRequestClose={() => setViewUpi(null)}><p>{viewUpi.upi_id} · {viewUpi.application}</p><p>Holder: {viewUpi.account_holder_name}</p><p>Linked bank: {viewUpi.bank_account_name} · {viewUpi.masked_bank_account_number}</p><p>Registered mobile: {viewUpi.registered_mobile || "Not provided"}</p><p>UPI configuration ID: {viewUpi.id}</p><p>UPI has no independent balance.</p></Modal> : null}
  </div>;
}

function AccountList({ type, accounts, busy, onAdd, onView, onEdit, onActive, onDefault }: {
  type: "cash" | "bank";
  accounts: PaymentAccountList["accounts"];
  busy: boolean;
  onAdd: () => void;
  onView: (account: PaymentAccountList["accounts"][number]) => void;
  onEdit: (account: PaymentAccountList["accounts"][number]) => void;
  onActive: (account: PaymentAccountList["accounts"][number], active: boolean) => void;
  onDefault: (account: PaymentAccountList["accounts"][number], isDefault: boolean) => void;
}) {
  const title = type === "cash" ? "Cash Accounts" : "Bank Accounts";
  return <>
    <div className="payment-account-list__heading"><h2>{title}</h2><Button type="button" onClick={onAdd}>{type === "cash" ? "Add Cash Account" : "Add Bank Account"}</Button></div>
    {accounts.length ? <div className="payment-account-list">{accounts.map((account) => <article className="payment-account-card" key={account.id}>
      <div className="payment-account-card__heading"><h3>{account.account_name}</h3><Tag type={account.active ? "green" : "warm-gray"}>{account.active ? "Active" : "Inactive"}</Tag>{account.is_default ? <Tag type="blue">Default</Tag> : null}</div>
      <p>{type === "cash" ? account.account_nickname || "Cash receiving account" : `${account.bank_name} · ${account.account_nickname || account.masked_account_number}`}</p>
      {type === "bank" ? <p>{account.account_holder_name} · {account.masked_account_number} · {account.ifsc_code}</p> : null}
      <p>Ledger balance: ₹{String(account.current_balance)} · Opening balance {account.opening_balance_recorded ? "recorded" : "not recorded"}</p>
      <div className="payment-account-card__actions"><Button type="button" kind="ghost" size="sm" onClick={() => onView(account)}>View</Button><Button type="button" kind="tertiary" size="sm" disabled={busy} onClick={() => onEdit(account)}>Edit</Button><Button type="button" kind="ghost" size="sm" disabled={busy} onClick={() => onActive(account, !account.active)}>{account.active ? "Deactivate" : "Activate"}</Button><Button type="button" kind="ghost" size="sm" disabled={busy || !account.active || account.is_default} onClick={() => onDefault(account, true)}>Set default</Button></div>
    </article>)}</div> : <InlineNotification kind="info" lowContrast hideCloseButton title={type === "cash" ? "No cash account configured" : "No bank account configured"} subtitle={type === "cash" ? "Add a Cash Account to receive and reconcile cash." : "Add a Bank Account to receive UPI and bank-transfer payments."} />}
  </>;
}

function AccountEditor({ initial, openingBalanceRecorded, busy, errorMessage, onClose, onSave }: {
  initial: PaymentAccountInput;
  openingBalanceRecorded: boolean;
  busy: boolean;
  errorMessage: string;
  onClose: () => void;
  onSave: (input: PaymentAccountInput) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  const isBank = value.accountType === "bank";
  const set = (name: string, next: string | boolean) => setValue((current) => ({ ...current, [name]: next }) as PaymentAccountInput);
  const submit = async () => {
    const normalized = isBank && value.accountType === "bank" ? { ...value, ifscCode: value.ifscCode.toUpperCase() } : value;
    await onSave(normalized);
  };
  return <Modal open modalHeading={value.accountId ? `Edit ${isBank ? "Bank" : "Cash"} Account` : `Add ${isBank ? "Bank" : "Cash"} Account`} modalLabel="Payment account" primaryButtonText={busy ? "Saving…" : "Save account"} primaryButtonDisabled={busy} secondaryButtonText="Cancel" onRequestClose={onClose} onRequestSubmit={() => void submit()}>
    {errorMessage ? <InlineNotification kind="error" lowContrast hideCloseButton title="Account could not be saved" subtitle={errorMessage} /> : null}
    <TextInput id="payment-account-name" labelText="Account name" value={value.accountName} onChange={(event) => set("accountName", event.currentTarget.value)} />
    {value.accountId ? <TextInput id="payment-account-id" labelText="Account ID" value={value.accountId} readOnly /> : null}
    <TextInput id="payment-account-nickname" labelText="Account nickname" value={value.nickname} onChange={(event) => set("nickname", event.currentTarget.value)} />
    {isBank && value.accountType === "bank" ? <>
      <TextInput id="bank-account-holder" labelText="Account holder name" value={value.accountHolderName} onChange={(event) => set("accountHolderName", event.currentTarget.value)} />
      <TextInput id="bank-name" labelText="Bank name" value={value.bankName} onChange={(event) => set("bankName", event.currentTarget.value)} />
      <TextInput id="bank-account-number" labelText="Account number" value={value.accountNumber} inputMode="numeric" autoComplete="off" onChange={(event) => set("accountNumber", event.currentTarget.value.replace(/\s/g, ""))} />
      <TextInput id="bank-account-number-confirm" labelText="Confirm account number" value={value.confirmAccountNumber} inputMode="numeric" autoComplete="off" onChange={(event) => set("confirmAccountNumber", event.currentTarget.value.replace(/\s/g, ""))} />
      <TextInput id="bank-ifsc" labelText="IFSC code" value={value.ifscCode} onChange={(event) => set("ifscCode", event.currentTarget.value.toUpperCase())} />
      <TextInput id="bank-branch" labelText="Branch name" value={value.branchName} onChange={(event) => set("branchName", event.currentTarget.value)} />
      <Select id="bank-kind" labelText="Account type" value={value.accountKind} onChange={(event) => set("accountKind", event.currentTarget.value)}><SelectItem value="savings" text="Savings" /><SelectItem value="current" text="Current" /></Select>
    </> : null}
    {!openingBalanceRecorded ? <div className="booking-fields"><TextInput id="account-opening-balance" labelText="Opening balance (optional, INR)" inputMode="decimal" value={value.openingBalance} onChange={(event) => set("openingBalance", event.currentTarget.value)} /><TextInput id="account-opening-date" type="date" labelText="Opening balance date" value={value.openingDate} onChange={(event) => set("openingDate", event.currentTarget.value)} /></div> : <p>Opening balance is recorded once in the account movement ledger.</p>}
    <Checkbox id="payment-account-default" labelText="Set as default account" checked={value.isDefault} onChange={(_event, state) => set("isDefault", state.checked)} />
    <TextArea id="payment-account-notes" labelText="Notes" value={value.notes} onChange={(event) => set("notes", event.currentTarget.value)} rows={2} />
    <p>Full account number is visible only while editing as Super Admin. Account lists show only the last four digits.</p>
  </Modal>;
}

function UpiEditor({ initial, bankAccounts, busy, errorMessage, onClose, onSave, onUpload }: {
  initial: UpiPaymentAccountInput;
  bankAccounts: PaymentAccountList["accounts"];
  busy: boolean;
  errorMessage: string;
  onClose: () => void;
  onSave: (input: UpiPaymentAccountInput) => Promise<void>;
  onUpload: (file?: File) => Promise<string | null>;
}) {
  const [value, setValue] = useState(initial);
  const set = (name: string, next: string | boolean) => setValue((current) => ({ ...current, [name]: next }));
  const selectedBank = bankAccounts.find((account) => account.id === value.bankAccountId);
  return <Modal open modalHeading={value.id ? "Edit UPI Account" : "Add UPI Account"} modalLabel="UPI receiving configuration" primaryButtonText={busy ? "Saving…" : "Save UPI account"} primaryButtonDisabled={busy || !bankAccounts.length} secondaryButtonText="Cancel" onRequestClose={onClose} onRequestSubmit={() => void onSave(value)}>
    {errorMessage ? <InlineNotification kind="error" lowContrast hideCloseButton title="UPI account needs attention" subtitle={errorMessage} /> : null}
    {!bankAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No active bank account" subtitle="Create an active Bank Account before adding a UPI ID." /> : null}
    <TextInput id="upi-display-name" labelText="Display name" value={value.displayName} onChange={(event) => set("displayName", event.currentTarget.value)} />
    <TextInput id="upi-vpa" labelText="UPI ID / VPA" value={value.upiId} onChange={(event) => set("upiId", event.currentTarget.value.trim().toLowerCase())} />
    <TextInput id="upi-holder-name" labelText="Account holder name" value={value.accountHolderName} onChange={(event) => set("accountHolderName", event.currentTarget.value)} />
    <Select id="upi-application" labelText="UPI application" value={value.application} onChange={(event) => set("application", event.currentTarget.value)}><SelectItem value="phonepe" text="PhonePe" /><SelectItem value="google_pay" text="Google Pay" /><SelectItem value="paytm" text="Paytm" /><SelectItem value="bhim" text="BHIM" /><SelectItem value="other" text="Other" /></Select>
    <TextInput id="upi-mobile" labelText="Registered mobile (optional)" type="tel" value={value.registeredMobile} onChange={(event) => set("registeredMobile", event.currentTarget.value)} />
    <Select id="upi-linked-bank" labelText="Linked bank account" value={value.bankAccountId} onChange={(event) => set("bankAccountId", event.currentTarget.value)}>{bankAccounts.map((account) => <SelectItem key={account.id} value={account.id} text={`${account.bank_name} · ${account.account_name} · ${account.masked_account_number}`} />)}</Select>
    <TextInput id="upi-linked-holder" labelText="Linked bank account number" value={selectedBank?.masked_account_number ?? ""} readOnly />
    <FileUploader accept={["image/png", "image/jpeg", "image/webp"]} buttonLabel="Choose QR image" labelTitle="QR code image (optional)" labelDescription="Private storage · PNG, JPEG or WebP · maximum 5 MB" filenameStatus="complete" maxFileSize={5 * 1024 * 1024} onAddFiles={(_event, content) => { void onUpload(content.addedFiles[0]).then((path) => { if (path) set("qrImagePath", path); }); }} />
    {value.qrImagePath ? <p>Private QR image configured.</p> : <p>No QR image configured.</p>}
    <Checkbox id="upi-default" labelText="Set as default UPI ID" checked={value.isDefault} onChange={(_event, state) => set("isDefault", state.checked)} />
    <Checkbox id="upi-active" labelText="Active" checked={value.active} onChange={(_event, state) => set("active", state.checked)} />
    <p>UPI is only a payment channel. Its receipts post once to the linked Bank account. Uploading a QR image does not confirm a payment.</p>
  </Modal>;
}
