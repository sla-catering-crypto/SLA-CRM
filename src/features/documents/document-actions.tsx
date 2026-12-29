"use client";

import { useState } from "react";
import { Button, InlineNotification, Modal } from "@carbon/react";
import { Download, Share, View } from "@carbon/icons-react";
import { WhatsAppComposer } from "@/features/whatsapp/whatsapp-composer";
import type { CustomerDocumentType } from "./types";

type MessageValues = { customerName: string; bookingCode: string; eventDate: string; venue: string; grandTotal: string; advance: string; outstanding: string; amount?: string; quotationNumber?: string };

export function DocumentActionButton({ documentType, bookingId, transactionId, customerPhone, values, label }: {
  documentType: CustomerDocumentType; bookingId: string; transactionId?: string; customerPhone: string; values: MessageValues; label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [open, setOpen] = useState(false);
  const [shareHelp, setShareHelp] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const documentUrl = documentId ? `/api/documents/${documentId}` : "";

  async function generate() {
    setBusy(true); setError(""); setShareHelp(false);
    const key = requestKey || crypto.randomUUID();
    setRequestKey(key);
    try {
      const response = await fetch("/api/documents/issue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documentType, bookingId, transactionId, requestKey: key }) });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string } | null;
        setError(body?.message ?? "Document generation failed. Retry after checking hosted Phase 7 setup.");
        return;
      }
      const id = response.headers.get("X-Document-ID");
      if (!id) { setError("The document was generated but its secure record could not be opened."); return; }
      setDocumentId(id); setRequestKey(""); setOpen(true);
    } catch {
      setError("Network error. The same request key is retained so retry does not issue a duplicate document.");
    } finally { setBusy(false); }
  }

  async function shareFile() {
    if (!documentId) return;
    try {
      const response = await fetch(`${documentUrl}?download=1`);
      if (!response.ok) throw new Error("unavailable");
      const file = new File([await response.blob()], `${documentType}.pdf`, { type: "application/pdf" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: values.bookingCode });
      else setShareHelp(true);
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") return;
      setShareHelp(true);
    }
  }

  const template = documentType === "quotation" ? "quotation" : documentType === "confirmation" ? "confirmation" : "payment_acknowledgement";
  return <>
    <Button type="button" kind="tertiary" size="sm" onClick={() => { if (documentId) setOpen(true); else void generate(); }} disabled={busy} renderIcon={documentId ? View : undefined}>{busy ? "Generating PDF…" : label ?? (documentId ? "Preview PDF" : documentType === "quotation" ? "Generate quotation" : documentType === "confirmation" ? "Generate confirmation" : "Generate receipt")}</Button>
    {error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Document unavailable" subtitle={error} /> : null}
    {documentId ? <Modal open={open} modalHeading={`${documentType} PDF`} size="lg" primaryButtonText="Close" onRequestClose={() => setOpen(false)} onRequestSubmit={() => setOpen(false)}>
      <div className="document-preview-toolbar">
        <a className="cds--btn cds--btn--primary" href={`${documentUrl}?download=1`} download>{<Download size={16} />} Download PDF</a>
        <Button kind="tertiary" renderIcon={Share} onClick={() => { void shareFile(); }}>Share file</Button>
        <a href={documentUrl} target="_blank" rel="noreferrer">Print preview</a>
        <WhatsAppComposer phone={customerPhone} values={{ ...values, quotationNumber: values.quotationNumber ?? documentType.toUpperCase() }} defaultTemplate={template} label="WhatsApp message" />
      </div>
      {shareHelp ? <InlineNotification kind="info" lowContrast hideCloseButton title="Attach the PDF manually" subtitle="Download the PDF, open the customer’s WhatsApp conversation, and attach the downloaded file. WhatsApp links cannot attach private files." /> : null}
      <iframe className="document-preview-frame" src={documentUrl} title={`Preview ${documentType} PDF`} />
    </Modal> : null}
  </>;
}

export function ExistingDocumentActions({ documentId, documentNumber, documentType, phone, values }: {
  documentId: string; documentNumber: string; documentType: CustomerDocumentType; phone: string; values: MessageValues;
}) {
  const [shareHelp, setShareHelp] = useState(false);
  const url = `/api/documents/${documentId}`;
  async function shareFile() {
    try {
      const response = await fetch(`${url}?download=1`);
      if (!response.ok) throw new Error("unavailable");
      const file = new File([await response.blob()], `${documentNumber}.pdf`, { type: "application/pdf" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: documentNumber });
      else setShareHelp(true);
    } catch (cause) { if (!(cause instanceof Error && cause.name === "AbortError")) setShareHelp(true); }
  }
  return <div className="document-actions">
    <a className="cds--btn cds--btn--tertiary" href={url} target="_blank" rel="noreferrer">Preview</a>
    <a className="cds--btn cds--btn--primary" href={`${url}?download=1`} download>{<Download size={16} />} Download</a>
    <Button kind="tertiary" size="sm" renderIcon={Share} onClick={() => { void shareFile(); }}>Share file</Button>
    <WhatsAppComposer phone={phone} values={{ ...values, quotationNumber: documentNumber }} defaultTemplate={documentType === "quotation" ? "quotation" : documentType === "confirmation" ? "confirmation" : "payment_acknowledgement"} />
    {shareHelp ? <InlineNotification kind="info" lowContrast hideCloseButton title="Attach the PDF manually" subtitle="Download it, open WhatsApp and attach the local PDF. No private document URL is shared." /> : null}
  </div>;
}
