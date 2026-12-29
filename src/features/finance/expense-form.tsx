"use client";

import { useMemo, useState } from "react";
import { Button, FileUploaderButton, InlineNotification, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { calculateExpenseTotals } from "@/lib/money/finance";
import { formatINR } from "@/lib/format/india";
import { saveFinanceExpense, saveSupplier } from "./actions";

type AccountOption = { id: string; account_name: string; account_type: "cash" | "bank"; active: boolean };
type UpiOption = { id: string; display_name: string; upi_id: string; bank_account_id: string; active: boolean };
type SupplierOption = { id: string; supplier_code: string; shop_name: string };
type CategoryOption = { id: string; category_key: string; label: string; cost_group: string };
type BookingOption = { id: string; booking_code: string; booking_type: string };
type SessionOption = { id: string; booking_id: string; session_name: string; starts_at: string; pricing_mode: string; billable_plates: number; plate_rate: string | null; fixed_fee: string | null };
type ExistingBill = { expense_code: string; supplier_id: string | null; supplier_name_snapshot: string; bill_number: string; purchase_date: string | null };
type Item = { itemName: string; quantity: string; unit: string; unitPrice: string; notes: string };
type Fields = Record<string, string>;

const todayIST = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const timeIST = () => new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
const units = ["kg", "grams", "litre", "ml", "pieces", "packets", "bags", "boxes", "dozen", "cylinders", "other"];

export function ExpenseForm({ suppliers, categories, bookings, sessions, accounts, upiAccounts, existingBills, postingEnabled = false }: {
  suppliers: SupplierOption[]; categories: CategoryOption[]; bookings: BookingOption[]; sessions: SessionOption[]; accounts: AccountOption[]; upiAccounts: UpiOption[]; existingBills: ExistingBill[]; postingEnabled?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"quick" | "detailed">("quick");
  const [items, setItems] = useState<Item[]>([{ itemName: "", quantity: "1", unit: "kg", unitPrice: "0.00", notes: "" }]);
  const [files, setFiles] = useState<File[]>([]);
  const [inlineSupplier, setInlineSupplier] = useState<SupplierOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [submissionKey, setSubmissionKey] = useState("");
  const [message, setMessage] = useState("");
  const [resultKind, setResultKind] = useState<"success" | "error">("error");
  const [fields, setFields] = useState<Fields>({ purchaseDate: todayIST(), purchaseTime: timeIST(), supplierId: "", supplierName: "", supplierMobile: "", billNumber: "",
    categoryId: categories.find((item) => item.category_key === "other")?.id ?? "", category: "other", description: "", bookingId: "", bookingSessionId: "",
    classification: "general_operating", quickAmount: "0.00", discount: "0.00", additionalCharges: "0.00", deliveryCharges: "0.00", roundingAdjustment: "0.00",
    amountPaid: "0.00", paymentMethod: "", accountId: "", upiAccountId: "", transferMethod: "", paymentDate: "", paymentTime: "", paymentReference: "", dueDate: "", billMissingReason: "", notes: "" });
  const selectedBooking = fields.bookingId;
  const filteredSessions = sessions.filter((session) => session.booking_id === selectedBooking);
  const duplicateBills = fields.billNumber.trim() ? existingBills.filter((bill) => bill.bill_number.trim().toLocaleLowerCase("en-IN") === fields.billNumber.trim().toLocaleLowerCase("en-IN")
    && ((!fields.supplierId && fields.supplierName.trim().toLocaleLowerCase("en-IN") === bill.supplier_name_snapshot.trim().toLocaleLowerCase("en-IN")) || fields.supplierId === bill.supplier_id)) : [];
  const totals = useMemo(() => {
    try { return calculateExpenseTotals({ items: mode === "detailed" ? items : [], quickAmount: fields.quickAmount, discount: fields.discount,
      additionalCharges: fields.additionalCharges, deliveryCharges: fields.deliveryCharges, roundingAdjustment: fields.roundingAdjustment }); }
    catch { return null; }
  }, [fields, items, mode]);
  const paid = new Decimal(fields.amountPaid || "0");
  const due = totals ? new Decimal(totals.total).minus(paid).toFixed(2) : "0.00";
  const update = (name: string, value: string) => setFields((current) => {
    if (name === "amountPaid") {
      const positiveAmount = /^\d+(?:\.\d{1,2})?$/.test(value) && new Decimal(value).gt(0);
      const zeroAmount = value === "" || /^0+(?:\.0{1,2})?$/.test(value);
      if (positiveAmount) return { ...current, amountPaid: value, paymentDate: current.paymentDate || todayIST(), paymentTime: current.paymentTime || timeIST() };
      if (zeroAmount) return { ...current, amountPaid: value, paymentMethod: "", accountId: "", upiAccountId: "", transferMethod: "", paymentDate: "", paymentTime: "", paymentReference: "" };
    }
    return { ...current, [name]: value };
  });
  const setSupplier = (id: string) => {
    const supplier = suppliers.find((item) => item.id === id);
    setFields((current) => ({ ...current, supplierId: id, supplierName: supplier?.shop_name ?? current.supplierName }));
  };
  const setCategory = (id: string) => {
    const category = categories.find((item) => item.id === id);
    setFields((current) => ({ ...current, categoryId: id, category: category?.category_key ?? "other" }));
  };
  async function createInlineSupplier() {
    if (!fields.supplierName.trim()) { setMessage("Enter a shop name before creating a supplier profile."); return; }
    try {
    const result = await saveSupplier({ shopName: fields.supplierName, mobileNumber: fields.supplierMobile, category: fields.category, contactPerson: "", alternateMobile: "", address: "", notes: "" });
    if (!result.ok || !result.id || !result.code) { setMessage(result.message); setResultKind("error"); return; }
    const next = { id: result.id, supplier_code: result.code, shop_name: fields.supplierName };
    setInlineSupplier(next); setFields((current) => ({ ...current, supplierId: String(result.id) })); setResultKind("success"); setMessage("Supplier profile created and linked to this expense.");
    } catch { setResultKind("error"); setMessage("Supplier creation could not be confirmed. Your entries are retained; check the supplier list before retrying."); }
  }
  const addFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = [...(event.currentTarget.files ?? [])];
    setFiles((current) => [...current, ...selected].slice(0, 5));
  };
  const setItem = (index: number, key: keyof Item, value: string) => setItems((current) => current.map((item, i) => i === index ? { ...item, [key]: value } : item));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    if (files.length > 5 || files.some((file) => file.size > 10 * 1024 * 1024)) { setBusy(false); setMessage("Use up to five bill files, each no larger than 10 MB."); return; }
    if (files.length === 0 && !fields.billMissingReason.trim()) { setBusy(false); setMessage("Attach a bill or record why one is unavailable."); return; }
    if (!totals) { setBusy(false); setMessage("Review the bill amounts and purchase items."); return; }
    if (paid.isNegative() || paid.gt(totals.total)) { setBusy(false); setMessage("Amount paid must be between zero and the bill total."); return; }
    const formData = { ...fields, billMissingReason: files.length ? "Bill upload pending; retry attachment from this expense if needed." : fields.billMissingReason,
      mode, items: mode === "detailed" ? items : [], totalAmount: totals.total };
    const key = submissionKey || crypto.randomUUID();
    if (!submissionKey) setSubmissionKey(key);
    try {
    const result = await saveFinanceExpense(formData, key);
    if (!result.ok || !result.id) { setBusy(false); setMessage(result.message); setResultKind("error"); return; }
    const uploadMessages: string[] = [];
    for (const file of files) {
      const upload = new FormData(); upload.set("file", file); upload.set("expenseId", result.id);
      try {
        const response = await fetch("/api/expense-bills", { method: "POST", body: upload });
        const payload = await response.json() as { ok?: boolean; path?: string; sha256?: string; message?: string };
        if (!response.ok || !payload.ok) uploadMessages.push(payload.message ?? `Could not upload ${file.name}.`);
      } catch { uploadMessages.push(`Could not finish upload for ${file.name}. Retry from the expense page.`); }
    }
    setBusy(false); setResultKind(uploadMessages.length ? "error" : "success");
    setMessage(uploadMessages.length ? `${result.code ?? "Expense"} saved. ${uploadMessages.join(" ")}` : `${result.code ?? "Expense"} saved with total ${formatINR(totals.total)}.`);
    router.push(`/finance/expenses/${result.id}`);
    } catch { setResultKind("error"); setMessage("The expense could not be confirmed. Your entries are retained; check expense history before retrying."); }
    finally { setBusy(false); }
  }

  return <form className="finance-form" onSubmit={(event) => void submit(event)}>
    {message ? <InlineNotification kind={resultKind} lowContrast hideCloseButton title={resultKind === "success" ? "Expense saved" : "Expense needs attention"} subtitle={message} /> : null}
    <fieldset className="finance-fieldset"><legend>Purchase details</legend>
      <div className="finance-form-grid">
        <TextInput id="purchase-date" type="date" labelText="Purchase date" value={fields.purchaseDate} onChange={(e) => update("purchaseDate", e.target.value)} required />
        <TextInput id="purchase-time" type="time" labelText="Purchase time" value={fields.purchaseTime} onChange={(e) => update("purchaseTime", e.target.value)} required />
        <Select id="supplier" labelText="Supplier profile (optional)" value={fields.supplierId} onChange={(e) => setSupplier(e.target.value)}><SelectItem value="" text="Small cash purchase / no profile" />{suppliers.map((supplier) => <SelectItem key={supplier.id} value={supplier.id} text={`${supplier.supplier_code} · ${supplier.shop_name}`} />)}{inlineSupplier ? <SelectItem value={inlineSupplier.id} text={`${inlineSupplier.supplier_code} · ${inlineSupplier.shop_name}`} /> : null}</Select>
        <TextInput id="shop-name" labelText="Shop or supplier name" value={fields.supplierName} onChange={(e) => update("supplierName", e.target.value)} />
        <TextInput id="supplier-mobile" labelText="Supplier mobile" value={fields.supplierMobile} onChange={(e) => update("supplierMobile", e.target.value)} />
        <Button className="finance-supplier-profile-action" type="button" kind="tertiary" onClick={() => void createInlineSupplier()}>Create supplier profile from these details</Button>
        <TextInput id="bill-number" labelText="Bill number" value={fields.billNumber} onChange={(e) => update("billNumber", e.target.value)} />
        {duplicateBills.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Possible duplicate bill" subtitle={duplicateBills.map((bill) => `${bill.expense_code}${bill.purchase_date ? ` · ${bill.purchase_date}` : ""}`).join("; ")} /> : null}
        <Select id="expense-category" labelText="Expense category" value={fields.categoryId} onChange={(e) => setCategory(e.target.value)}><SelectItem value="" text="Choose a category" />{categories.map((category) => <SelectItem key={category.id} value={category.id} text={category.label} />)}</Select>
        <TextInput id="expense-description" labelText="Expense description" value={fields.description} onChange={(e) => update("description", e.target.value)} required />
      </div>
    </fieldset>

    <fieldset className="finance-fieldset"><legend>Purchase items</legend>
      <div className="finance-mode-switch" role="group" aria-label="Expense entry mode">
        <Button type="button" kind={mode === "quick" ? "primary" : "tertiary"} onClick={() => setMode("quick")}>Quick expense</Button>
        <Button type="button" kind={mode === "detailed" ? "primary" : "tertiary"} onClick={() => setMode("detailed")}>Detailed items</Button>
        <span>Switching modes keeps both sets of values.</span>
      </div>
      {mode === "quick" ? <TextInput id="quick-amount" labelText="Amount" inputMode="decimal" value={fields.quickAmount} onChange={(e) => update("quickAmount", e.target.value)} required /> : <>
        {items.map((item, index) => <div className="finance-item-card" key={`item-${index}`}>
          <div className="finance-form-grid">
            <TextInput id={`item-name-${index}`} labelText="Item name" value={item.itemName} onChange={(e) => setItem(index, "itemName", e.target.value)} />
            <TextInput id={`item-quantity-${index}`} labelText="Quantity" inputMode="decimal" value={item.quantity} onChange={(e) => setItem(index, "quantity", e.target.value)} />
            <Select id={`item-unit-${index}`} labelText="Unit" value={item.unit} onChange={(e) => setItem(index, "unit", e.target.value)}>{units.map((unit) => <SelectItem key={unit} value={unit} text={unit} />)}</Select>
            <TextInput id={`item-price-${index}`} labelText="Unit price" inputMode="decimal" value={item.unitPrice} onChange={(e) => setItem(index, "unitPrice", e.target.value)} />
            <TextInput id={`item-notes-${index}`} labelText="Notes" value={item.notes} onChange={(e) => setItem(index, "notes", e.target.value)} />
            <p className="finance-line-total">Line amount: {totals?.lineAmounts[index] ? formatINR(totals.lineAmounts[index]) : "Review values"}</p>
          </div>
          <Button type="button" kind="danger--tertiary" disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove item</Button>
        </div>)}
        <Button type="button" kind="tertiary" onClick={() => setItems((current) => [...current, { itemName: "", quantity: "1", unit: "kg", unitPrice: "0.00", notes: "" }])}>Add purchase item</Button>
      </>}
      <div className="finance-form-grid finance-bill-adjustments">
        <TextInput id="discount" labelText="Bill discount" inputMode="decimal" value={fields.discount} onChange={(e) => update("discount", e.target.value)} />
        <TextInput id="additional-charges" labelText="Additional charges" inputMode="decimal" value={fields.additionalCharges} onChange={(e) => update("additionalCharges", e.target.value)} />
        <TextInput id="delivery-charges" labelText="Delivery charges" inputMode="decimal" value={fields.deliveryCharges} onChange={(e) => update("deliveryCharges", e.target.value)} />
        <TextInput id="rounding-adjustment" labelText="Rounding adjustment" inputMode="decimal" value={fields.roundingAdjustment} onChange={(e) => update("roundingAdjustment", e.target.value)} />
      </div>
      <div className="finance-total-panel"><p>Bill total</p><strong>{totals ? formatINR(totals.total) : "Review the entered amounts"}</strong></div>
    </fieldset>

    <fieldset className="finance-fieldset"><legend>Cost classification</legend>
      <div className="finance-form-grid">
        <Select id="expense-classification" labelText="Classification" value={fields.classification} onChange={(e) => update("classification", e.target.value)}>
          <SelectItem value="direct_session" text="Direct session expense" /><SelectItem value="shared_booking" text="Shared booking expense" /><SelectItem value="general_operating" text="General operating expense" /><SelectItem value="asset_purchase" text="Asset purchase" /><SelectItem value="unallocated" text="Unallocated expense" />
        </Select>
        <Select id="expense-booking" labelText="Related booking (optional)" value={fields.bookingId} onChange={(e) => { update("bookingId", e.target.value); update("bookingSessionId", ""); }}><SelectItem value="" text="No booking" />{bookings.map((booking) => <SelectItem key={booking.id} value={booking.id} text={`${booking.booking_code} · ${booking.booking_type === "outside_vanta" ? "Outside Vanta" : "Catering"}`} />)}</Select>
        {fields.classification === "direct_session" ? <Select id="expense-session" labelText="Related meal session" value={fields.bookingSessionId} onChange={(e) => update("bookingSessionId", e.target.value)}><SelectItem value="" text="Choose a session" />{filteredSessions.map((session) => <SelectItem key={session.id} value={session.id} text={`${new Date(session.starts_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} · ${session.session_name}`} />)}</Select> : null}
        <TextInput id="due-date" type="date" labelText="Supplier due date" value={fields.dueDate} onChange={(e) => update("dueDate", e.target.value)} />
      </div>
    </fieldset>

    <fieldset className="finance-fieldset"><legend>Payment</legend>
      <div className="finance-form-grid">
        <TextInput id="amount-paid" labelText="Amount paid now" inputMode="decimal" value={fields.amountPaid} onChange={(e) => update("amountPaid", e.target.value)} />
        {paid.gt(0) ? <>
          <Select id="expense-payment-method" labelText="Payment method" value={fields.paymentMethod} onChange={(e) => setFields((current) => ({ ...current, paymentMethod: e.target.value, accountId: "", upiAccountId: "", transferMethod: "" }))}><SelectItem value="" text="Choose method" /><SelectItem value="cash" text="Cash" /><SelectItem value="upi" text="UPI" /><SelectItem value="bank_transfer" text="Bank transfer" /></Select>
          <Select id="expense-account" labelText="Paying account" value={fields.accountId} onChange={(e) => setFields((current) => ({ ...current, accountId: e.target.value, upiAccountId: "" }))}><SelectItem value="" text="Choose account" />{accounts.filter((account) => account.active && account.account_type === (fields.paymentMethod === "cash" ? "cash" : "bank")).map((account) => <SelectItem key={account.id} value={account.id} text={account.account_name} />)}</Select>
          <TextInput id="payment-date" type="date" labelText="Payment date" value={fields.paymentDate} onChange={(e) => update("paymentDate", e.target.value)} />
          <TextInput id="payment-time" type="time" labelText="Payment time" value={fields.paymentTime} onChange={(e) => update("paymentTime", e.target.value)} />
          {fields.paymentMethod === "upi" ? <Select id="expense-upi-account" labelText="Linked UPI account" value={fields.upiAccountId} onChange={(e) => update("upiAccountId", e.target.value)}><SelectItem value="" text="Choose linked UPI account" />{upiAccounts.filter((upi) => upi.active && upi.bank_account_id === fields.accountId).map((upi) => <SelectItem key={upi.id} value={upi.id} text={`${upi.display_name} · ${upi.upi_id}`} />)}</Select> : null}
          {fields.paymentMethod === "bank_transfer" ? <Select id="expense-transfer-method" labelText="Bank transfer type" value={fields.transferMethod} onChange={(e) => update("transferMethod", e.target.value)}><SelectItem value="" text="Choose transfer type" />{[["neft", "NEFT"], ["rtgs", "RTGS"], ["imps", "IMPS"], ["internal_bank_transfer", "Internal bank transfer"], ["other", "Other"]].map(([code, label]) => <SelectItem key={code} value={code} text={label} />)}</Select> : null}
          {fields.paymentMethod !== "cash" ? <TextInput id="payment-reference" labelText="Transaction reference" value={fields.paymentReference} onChange={(e) => update("paymentReference", e.target.value)} /> : null}
        </> : <p>No account or payment details are needed while amount paid is zero.</p>}
        <div className="finance-total-panel"><p>Remaining supplier payable</p><strong>{formatINR(due)}</strong></div>
      </div>
    </fieldset>

    <fieldset className="finance-fieldset"><legend>Bill attachments</legend>
      <FileUploaderButton labelText="Choose bills" accept={[".jpg", ".jpeg", ".png", ".webp", ".pdf"]} multiple onChange={addFiles} />
      <input className="finance-camera-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" multiple aria-label="Take a bill photo" onChange={addFiles} />
      <Button type="button" kind="tertiary" onClick={() => document.querySelector<HTMLInputElement>(".finance-camera-input")?.click()}>Use camera or gallery</Button>
      <p>JPEG, PNG, WebP or PDF, up to 10 MB each and five per expense. Files stay private.</p>
      {files.map((file, index) => <div className="finance-file-row" key={`${file.name}-${file.lastModified}-${index}`}>{file.name} · {Math.ceil(file.size / 1024)} KB <Button type="button" kind="ghost" onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Remove</Button></div>)}
      {files.length === 0 ? <TextArea id="bill-missing-reason" labelText="Reason bill is unavailable" value={fields.billMissingReason} onChange={(e) => update("billMissingReason", e.target.value)} /> : null}
    </fieldset>
    <TextArea id="expense-notes" labelText="Notes" value={fields.notes} onChange={(e) => update("notes", e.target.value)} />
    <div className="finance-form-actions"><Button type="submit" disabled={busy || !postingEnabled}>{busy ? "Saving expense…" : "Save expense"}</Button><Button type="button" kind="tertiary" onClick={() => router.push("/finance/expenses")}>Cancel</Button></div>
  </form>;
}
