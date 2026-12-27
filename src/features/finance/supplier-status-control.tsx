"use client";

import { useState } from "react";
import { Button, InlineNotification, Modal, TextArea } from "@carbon/react";
import { setSupplierActive } from "./actions";

export function SupplierStatusControl({ supplierId, active }: { supplierId: string; active: boolean }) {
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function submit() { setBusy(true); try { const result = await setSupplierActive({ supplierId, active: !active, reason }); setMessage(result.message); if (result.ok) window.location.reload(); } catch { setMessage("Supplier status could not be confirmed. Refresh the supplier before trying again."); } finally { setBusy(false); } }
  return <><Button kind="tertiary" onClick={() => setOpen(true)}>{active ? "Deactivate supplier" : "Reactivate supplier"}</Button>
    <Modal open={open} modalHeading={active ? "Deactivate supplier" : "Reactivate supplier"} primaryButtonText={busy ? "Saving…" : "Save status"} secondaryButtonText="Cancel" primaryButtonDisabled={busy || reason.trim().length < 3} onRequestClose={() => setOpen(false)} onRequestSubmit={() => void submit()}>
      <p>Existing purchases and payment history are preserved.</p><TextArea id={`supplier-status-reason-${supplierId}`} labelText="Reason" value={reason} onChange={(event) => setReason(event.target.value)} />
      {message ? <InlineNotification kind="error" lowContrast hideCloseButton title="Status not changed" subtitle={message} /> : null}
    </Modal>
  </>;
}
