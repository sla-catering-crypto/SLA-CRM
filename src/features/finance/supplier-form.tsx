"use client";

import { useState } from "react";
import { Button, InlineNotification, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { useRouter } from "next/navigation";
import { saveSupplier } from "./actions";

type ExistingSupplier = { id: string; supplier_code: string; shop_name: string; mobile_number: string; alternate_mobile: string };
export function SupplierForm({ categories, duplicates }: { categories: string[]; duplicates: ExistingSupplier[] }) {
  const router = useRouter();
  const [value, setValue] = useState({ shopName: "", contactPerson: "", mobileNumber: "", alternateMobile: "", address: "", category: "other", notes: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const normalizedMobile = value.mobileNumber.replace(/\D/g, "").replace(/^91(?=[6-9]\d{9}$)/, "");
  const similar = duplicates.filter((item) => {
    const existingMobile = item.mobile_number.replace(/\D/g, "").replace(/^91(?=[6-9]\d{9}$)/, "");
    const existingAlternate = item.alternate_mobile.replace(/\D/g, "").replace(/^91(?=[6-9]\d{9}$)/, "");
    return (normalizedMobile.length === 10 && [existingMobile, existingAlternate].includes(normalizedMobile))
      || (value.shopName.trim().length > 2 && item.shop_name.toLocaleLowerCase("en-IN").includes(value.shopName.trim().toLocaleLowerCase("en-IN")));
  });
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const result = await saveSupplier(value);
      setSuccess(result.ok); setMessage(result.message);
      if (result.ok && result.id) router.push(`/finance/suppliers/${result.id}`);
    } catch {
      setSuccess(false); setMessage("Supplier details could not be confirmed. Check the supplier list before retrying.");
    } finally { setBusy(false); }
  }
  const update = (key: keyof typeof value, next: string) => setValue((current) => ({ ...current, [key]: next }));
  return <form className="finance-form" onSubmit={(event) => void submit(event)}>
    {message ? <InlineNotification kind={success ? "success" : "error"} lowContrast hideCloseButton title={success ? "Supplier saved" : "Supplier not saved"} subtitle={message} /> : null}
    {similar.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Possible duplicate supplier" subtitle={similar.map((item) => `${item.supplier_code} · ${item.shop_name}`).join("; ")} /> : null}
    <div className="finance-form-grid">
      <TextInput id="supplier-shop" labelText="Shop name" value={value.shopName} onChange={(event) => update("shopName", event.target.value)} required />
      <TextInput id="supplier-contact" labelText="Contact person" value={value.contactPerson} onChange={(event) => update("contactPerson", event.target.value)} />
      <TextInput id="supplier-mobile" labelText="Mobile number" value={value.mobileNumber} onChange={(event) => update("mobileNumber", event.target.value)} />
      <TextInput id="supplier-alt-mobile" labelText="Alternate mobile" value={value.alternateMobile} onChange={(event) => update("alternateMobile", event.target.value)} />
      <Select id="supplier-category" labelText="Category" value={value.category} onChange={(event) => update("category", event.target.value)}>{categories.map((category) => <SelectItem key={category} value={category} text={category.replaceAll("_", " ")} />)}</Select>
      <TextArea id="supplier-address" labelText="Address" value={value.address} onChange={(event) => update("address", event.target.value)} />
      <TextArea id="supplier-notes" labelText="Notes" value={value.notes} onChange={(event) => update("notes", event.target.value)} />
    </div>
    <div className="finance-form-actions"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save supplier"}</Button><Button type="button" kind="tertiary" onClick={() => router.push("/finance/suppliers")}>Cancel</Button></div>
  </form>;
}
