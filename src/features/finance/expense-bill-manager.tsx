"use client";

import Image from "next/image";
import { useState } from "react";
import { Button, InlineNotification, Select, SelectItem } from "@carbon/react";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

type Attachment = { id: string; original_name: string; mime_type: string; byte_size: number; revision: number; replaced_attachment_id: string | null };

export function ExpenseBillManager({ expenseId, attachments, missingReason, postingEnabled = false, userEmail }: { expenseId: string; attachments: Attachment[]; missingReason: string; postingEnabled?: boolean; userEmail?: string }) {
  const [files, setFiles] = useState<File[]>([]); const [replaceId, setReplaceId] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const [ok, setOk] = useState(false);
  async function upload() {
    if (!files.length) { setMessage("Choose one or more bill files."); setOk(false); return; }
    if (attachments.length + (replaceId ? 0 : files.length) > 5 || files.some((file) => file.size > 10 * 1024 * 1024)) { setMessage("Use no more than five files total, each no larger than 10 MB."); setOk(false); return; }
    setBusy(true); const failures: string[] = [];
    for (const file of files) {
      const payload = new FormData(); payload.set("file", file); payload.set("expenseId", expenseId); if (replaceId) payload.set("replaceId", replaceId);
      try {
        const response = await fetch("/api/expense-bills", { method: "POST", body: payload });
        const result = await response.json() as { ok?: boolean; message?: string };
        if (!response.ok || !result.ok) failures.push(`${file.name}: ${result.message ?? "upload failed"}`);
      } catch { failures.push(`${file.name}: upload could not finish`); }
    }
    setBusy(false); setOk(failures.length === 0); setMessage(failures.length ? failures.join("; ") : "Bills uploaded to private storage.");
    if (!failures.length) { setFiles([]); setReplaceId(""); window.location.reload(); }
  }
  return <div className="finance-bill-manager">
    {attachments.length ? <div className="finance-attachment-list">{attachments.map((attachment) => <article className="finance-attachment-card" key={attachment.id}>
      {attachment.mime_type.startsWith("image/") ? <a href={`/api/expense-bills/${attachment.id}`} target="_blank" rel="noreferrer" aria-label={`Preview ${attachment.original_name}`}><Image src={`/api/expense-bills/${attachment.id}`} alt={attachment.original_name} width={120} height={90} unoptimized /></a> : <div className="finance-pdf-preview" aria-label={`PDF bill ${attachment.original_name}`}>PDF</div>}
      <div><a href={`/api/expense-bills/${attachment.id}`} target="_blank" rel="noreferrer">Preview {attachment.original_name}</a><p>{attachment.mime_type} · {Math.ceil(attachment.byte_size / 1024)} KB · revision {attachment.revision}</p>{attachment.replaced_attachment_id ? <p>Replaces an earlier attachment.</p> : null}</div>
      <a className="cds--btn cds--btn--tertiary" href={`/api/expense-bills/${attachment.id}?download=1`}>Download</a>
      <RecordActionsMenu entityType="bill_attachment" entityId={attachment.id} label="bill attachment" userEmail={userEmail} />
    </article>)}</div> : <p>No private bill attachments have been linked.</p>}
    {missingReason ? <p><strong>Bill note:</strong> {missingReason}</p> : null}
    <div className="finance-upload-control"><label htmlFor={`bill-upload-${expenseId}`}>Add bill files</label><input id={`bill-upload-${expenseId}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" multiple disabled={!postingEnabled} onChange={(event) => setFiles((current) => [...current, ...(event.currentTarget.files ?? [])].slice(0, 5))} />
      {attachments.length ? <Select id={`bill-replacement-${expenseId}`} labelText="Replace existing bill (optional)" value={replaceId} onChange={(event) => setReplaceId(event.target.value)}><SelectItem value="" text="Add as a new bill" />{attachments.map((attachment) => <SelectItem key={attachment.id} value={attachment.id} text={`Revision ${attachment.revision} · ${attachment.original_name}`} />)}</Select> : null}
      {files.map((file, index) => <span key={`${file.name}-${file.lastModified}-${index}`}>{file.name} <Button type="button" kind="ghost" onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Remove</Button></span>)}
      <Button type="button" disabled={busy || !postingEnabled} onClick={() => void upload()}>{busy ? "Uploading…" : "Upload bills"}</Button>
    </div>
    {message ? <InlineNotification kind={ok ? "success" : "error"} lowContrast hideCloseButton title={ok ? "Bills saved" : "Bill upload needs attention"} subtitle={message} /> : null}
  </div>;
}
