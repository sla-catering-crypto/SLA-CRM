"use client";

import { useMemo, useState } from "react";
import { Button, Modal, Select, SelectItem, TextArea } from "@carbon/react";
import { buildWhatsAppMessage, buildWhatsAppUrl, type MessageLanguage, type WhatsAppTemplate, type WhatsAppValues } from "./messages";

const templateOptions: Array<{ value: WhatsAppTemplate; label: string }> = [
  { value: "greeting", label: "Greeting" }, { value: "quotation", label: "Quotation" },
  { value: "confirmation", label: "Booking confirmation" }, { value: "location", label: "Request location" },
  { value: "timing", label: "Confirm timing" }, { value: "payment_reminder", label: "Payment reminder" },
  { value: "payment_acknowledgement", label: "Payment acknowledgement" }, { value: "thank_you", label: "Thank-you" },
  { value: "review", label: "Google review" },
];

export function WhatsAppComposer({ phone, values, defaultTemplate = "greeting", label = "WhatsApp customer" }: { phone: string; values: WhatsAppValues; defaultTemplate?: WhatsAppTemplate; label?: string }) {
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState<WhatsAppTemplate>(defaultTemplate);
  const [language, setLanguage] = useState<MessageLanguage>("en");
  const initial = useMemo(() => buildWhatsAppMessage(template, language, values), [template, language, values]);
  const [message, setMessage] = useState(initial);
  const url = buildWhatsAppUrl(phone, message);
  return <>
    <Button kind="tertiary" size="sm" onClick={() => { setMessage(initial); setOpen(true); }}>{label}</Button>
    <Modal open={open} modalHeading="Review WhatsApp message" primaryButtonText="Open WhatsApp" secondaryButtonText="Cancel" onRequestClose={() => setOpen(false)} onRequestSubmit={() => { if (url) window.open(url, "_blank", "noopener,noreferrer"); setOpen(false); }} primaryButtonDisabled={!url}>
      <p>WhatsApp will open with this editable draft. No message is sent automatically.</p>
      {!url ? <p role="alert">The customer mobile number is not a valid Indian WhatsApp number.</p> : null}
      <Select id="whatsapp-template" labelText="Message" value={template} onChange={(event) => { const next = event.currentTarget.value as WhatsAppTemplate; setTemplate(next); setMessage(buildWhatsAppMessage(next, language, values)); }}>
        {templateOptions.map((option) => <SelectItem key={option.value} value={option.value} text={option.label} />)}
      </Select>
      <Select id="whatsapp-language" labelText="Language" value={language} onChange={(event) => { const next = event.currentTarget.value as MessageLanguage; setLanguage(next); setMessage(buildWhatsAppMessage(template, next, values)); }}>
        <SelectItem value="en" text="English" /><SelectItem value="te" text="తెలుగు" />
      </Select>
      <TextArea id="whatsapp-message" labelText="Message preview and edit" rows={12} value={message} onChange={(event) => setMessage(event.currentTarget.value)} />
    </Modal>
  </>;
}
