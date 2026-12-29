"use client";

import { useRef, useState } from "react";
import { Button, Checkbox, InlineNotification, Modal, NumberInput, RadioButton, RadioButtonGroup, TextInput, Toggle } from "@carbon/react";
import { saveBusinessPolicy, type PolicyActionResult } from "./policy-actions";
import type { BusinessPolicy } from "./policy-types";

function dateInIndia(value: string) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function BusinessPolicyForm({ policy }: { policy: BusinessPolicy }) {
  const [perPlate, setPerPlate] = useState(policy.per_plate_enabled);
  const [fixedContract, setFixedContract] = useState(policy.fixed_contract_enabled);
  const [advanceRequired, setAdvanceRequired] = useState(policy.advance_required);
  const [minimumAdvance, setMinimumAdvance] = useState(policy.minimum_advance);
  const [cash, setCash] = useState(policy.allowed_payment_methods.includes("cash"));
  const [upi, setUpi] = useState(policy.allowed_payment_methods.includes("upi"));
  const [bankTransfer, setBankTransfer] = useState(policy.allowed_payment_methods.includes("bank_transfer"));
  const [fixedDiscount, setFixedDiscount] = useState(policy.fixed_discount_enabled);
  const [percentageDiscount, setPercentageDiscount] = useState(policy.percentage_discount_enabled);
  const [customerCredit, setCustomerCredit] = useState(policy.customer_credit_enabled);
  const [effectiveAt, setEffectiveAt] = useState(dateInIndia(policy.effective_at));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<PolicyActionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const policyRequest = useRef({ key: "", fingerprint: "" });

  const submitPolicy = async () => {
    setBusy(true);
    const values = {
      gstRegistrationStatus: "unregistered",
      gstCollectionEnabled: false,
      gstTaxInvoicesEnabled: false,
      perPlateEnabled: perPlate,
      fixedContractEnabled: fixedContract,
      advanceRequired,
      minimumAdvance: advanceRequired ? minimumAdvance : "0.00",
      allowedPaymentMethods: [cash ? "cash" : null, upi ? "upi" : null, bankTransfer ? "bank_transfer" : null].filter((value): value is "cash" | "upi" | "bank_transfer" => value !== null),
      fixedDiscountEnabled: fixedDiscount,
      percentageDiscountEnabled: percentageDiscount,
      percentageDiscountBasis: "full_subtotal",
      customerCreditEnabled: customerCredit,
      effectiveAt,
    };
    const fingerprint = JSON.stringify(values);
    if (policyRequest.current.fingerprint !== fingerprint) policyRequest.current = { key: crypto.randomUUID(), fingerprint };
    try { const saved = await saveBusinessPolicy(values, policyRequest.current.key); setResult(saved); if (saved.ok) setConfirmOpen(false); }
    catch { setResult({ ok: false, message: "The policy change could not be confirmed. Your entries are retained; review the active policy before retrying." }); }
    finally { setBusy(false); }
  };

  return <div className="business-policy-editor">
    {result ? <InlineNotification kind={result.ok ? "success" : "error"} lowContrast hideCloseButton title={result.ok ? "Policy saved" : "Policy not saved"} subtitle={result.message} /> : null}
    <RadioButtonGroup legendText="GST registration status" name="gst-registration-status" valueSelected="unregistered" orientation="horizontal">
      <RadioButton id="gst-unregistered" value="unregistered" labelText="Unregistered" />
      <RadioButton id="gst-registered" value="registered" labelText="Registered · tax setup required" disabled />
    </RadioButtonGroup>
    <InlineNotification kind="info" lowContrast hideCloseButton title="GST collection and tax invoices are disabled" subtitle="Changing registration status or enabling GST requires accountant reviewed tax configuration and a separate validated change." />

    <div className="settings-toggle-grid">
      <Toggle id="policy-per-plate" labelText="Per-plate pricing" labelA="Off" labelB="On" toggled={perPlate} onToggle={setPerPlate} />
      <Toggle id="policy-fixed-contract" labelText="Fixed contract pricing" labelA="Off" labelB="On" toggled={fixedContract} onToggle={setFixedContract} />
      <Toggle id="policy-advance-required" labelText="Advance required" labelA="No" labelB="Yes" toggled={advanceRequired} onToggle={setAdvanceRequired} />
      <NumberInput id="policy-minimum-advance" label="Minimum advance (INR)" min={0} step={0.01} value={minimumAdvance} disabled={!advanceRequired} onChange={(_event, state) => setMinimumAdvance(String(state.value))} />
      <Toggle id="policy-fixed-discount" labelText="Fixed amount discount" labelA="Off" labelB="On" toggled={fixedDiscount} onToggle={setFixedDiscount} />
      <Toggle id="policy-percentage-discount" labelText="Percentage discount" labelA="Off" labelB="On" toggled={percentageDiscount} onToggle={setPercentageDiscount} />
      <Toggle id="policy-customer-credit" labelText="Excess payment becomes customer credit" labelA="Off" labelB="On" toggled={customerCredit} onToggle={setCustomerCredit} />
    </div>

    <div className="business-policy-editor__section">
      <h3>Percentage discount basis</h3>
      <p>Approved basis: apply the percentage to the full pre-discount subtotal, including vehicle and additional charges. Round to paise using half-up rounding.</p>
    </div>
    <div className="business-policy-editor__section">
      <h3>Cancellation and vehicle charges</h3>
      <p>Cancellation is reviewed case by case by the Super Admin. Completed meal session charges are retained. Vehicle charges remain separate from food pricing.</p>
    </div>

    <h3>Allowed payment methods</h3>
    <div className="settings-toggle-grid">
      <Checkbox id="policy-method-cash" labelText="Cash" checked={cash} onChange={(_event, state) => setCash(state.checked)} />
      <Checkbox id="policy-method-upi" labelText="UPI" checked={upi} onChange={(_event, state) => setUpi(state.checked)} />
      <Checkbox id="policy-method-bank" labelText="Bank transfer" checked={bankTransfer} onChange={(_event, state) => setBankTransfer(state.checked)} />
    </div>

    <TextInput id="policy-effective-date" type="date" labelText="Effective date (India)" value={effectiveAt} onChange={(event) => setEffectiveAt(event.currentTarget.value)} />
    <p>Currency INR · 2 decimal places · Asia/Kolkata · 12-hour time</p>
    <Button type="button" onClick={() => setConfirmOpen(true)} disabled={busy}>Review policy change</Button>

    <Modal open={confirmOpen} modalHeading="Confirm financial policy change" modalLabel="Business policy" primaryButtonText="Save policy version" primaryButtonDisabled={busy} secondaryButtonText="Review again" onRequestClose={() => setConfirmOpen(false)} onRequestSubmit={() => void submitPolicy()}>
      {result && !result.ok ? <InlineNotification kind="error" lowContrast hideCloseButton title="Policy not saved" subtitle={result.message} /> : null}
      <p>This will append an immutable policy version effective {effectiveAt}. Confirmed bookings keep their saved policy snapshot.</p>
      <p>Percentage discounts apply to the full subtotal, including vehicle and additional charges.</p>
    </Modal>
  </div>;
}
