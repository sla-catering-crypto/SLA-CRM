"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";

import Link from "next/link";
import { useState } from "react";
import { Button, InlineNotification, TextArea, TextInput } from "@carbon/react";
import { FormSection, PageContainer, PageHeader } from "@/components/page-layout";
import { saveCustomer, type CustomerActionState } from "./actions";
import type { CustomerFormValues } from "./customer-schema";

const initialState: CustomerActionState = { ok: false, message: "" };

export function CustomerForm({ customerId = "", revision, requestId, initialValues, mode, existingCustomers = [] }: {
  customerId?: string;
  revision?: number;
  requestId: string;
  initialValues: CustomerFormValues;
  mode: "create" | "edit";
  existingCustomers?: { id: string; customerCode: string; fullName: string; mobile: string; normalizedMobile: string }[];
}) {
  const [mobileValue, setMobileValue] = useState(initialValues.mobile);
  const [state, action, pending] = useSafeActionState(saveCustomer, initialState);
  const digits = mobileValue.replace(/\D/g, "").replace(/^91(?=[6-9]\d{9}$)/, "");
  const duplicateSuggestions = mode === "create" && digits.length >= 7
    ? existingCustomers.filter((customer) => customer.normalizedMobile.includes(digits)).slice(0, 5)
    : [];
  return <PageContainer className="customer-page">
    <div className="booking-page__column">
      <PageHeader title={mode === "create" ? "New customer" : "Edit customer"} current={mode === "create" ? "New customer" : "Edit customer"} description="Customer contact details are available only to the authorized owner." />
      {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Saved" : "Unable to save customer"} subtitle={state.message} /> : null}
      {state.ok && state.customerId ? <p><Link href={`/customers/${state.customerId}`}>Open customer details</Link></p> : null}
      <PreservedForm action={action}>
        <input type="hidden" name="customer_id" value={customerId} />
        <input type="hidden" name="revision" value={revision ?? ""} />
        <input type="hidden" name="request_id" value={requestId} />
        <FormSection title="Contact details" description="Mobile numbers are normalized server-side for Indian contact matching.">
          <div className="booking-fields">
            <TextInput id="customer-full-name" name="full_name" labelText="Full name" defaultValue={initialValues.fullName} required maxLength={120} />
            <TextInput id="customer-mobile" name="mobile" labelText="Mobile number" type="tel" inputMode="tel" value={mobileValue} onChange={(event) => setMobileValue(event.currentTarget.value)} required maxLength={20} />
            <TextInput id="customer-alternate-mobile" name="alternate_mobile" labelText="Alternate mobile number (optional)" type="tel" inputMode="tel" defaultValue={initialValues.alternateMobile} maxLength={20} />
          </div>
          {duplicateSuggestions.length ? <><InlineNotification kind="info" lowContrast hideCloseButton title="Possible existing customers" subtitle="Shared mobile numbers are allowed; review these records before creating another customer." /><ul>{duplicateSuggestions.map((customer) => <li key={customer.id}><Link href={`/customers/${customer.id}`}>{customer.fullName} · {customer.customerCode} · {customer.mobile}</Link></li>)}</ul></> : null}
          <TextArea id="customer-address" name="address" labelText="Address" rows={3} defaultValue={initialValues.address} maxLength={1000} />
          <TextArea id="customer-notes" name="notes" labelText="Notes" rows={3} defaultValue={initialValues.notes} maxLength={2000} />
        </FormSection>
        <div className="booking-form__actions">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : mode === "create" ? "Create customer" : "Save changes"}</Button>
          <Button kind="tertiary" as={Link} href="/customers">Cancel</Button>
        </div>
      </PreservedForm>
    </div>
  </PageContainer>;
}
