"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, InlineNotification, Modal } from "@carbon/react";
import { archiveCustomer } from "./actions";

export function ArchiveCustomerButton({ customerId, revision, requestId }: { customerId: string; revision: number; requestId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const archive = () => startTransition(async () => {
    try {
      const result = await archiveCustomer(customerId, revision, requestId);
      setMessage(result.message);
      if (result.ok) router.push("/customers");
    } catch { setMessage("Customer archive could not be confirmed. Review its current status before retrying."); }
  });
  return <>
    <Button kind="danger--tertiary" onClick={() => setOpen(true)}>Archive customer</Button>
    {message && !open ? <InlineNotification kind="error" lowContrast hideCloseButton title="Customer not archived" subtitle={message} /> : null}
    <Modal open={open} modalHeading="Archive this customer?" modalLabel="Confirm customer archive" primaryButtonText={pending ? "Archiving…" : "Archive customer"} secondaryButtonText="Cancel" danger primaryButtonDisabled={pending} onRequestClose={() => setOpen(false)} onRequestSubmit={archive}>
      <p>Archiving hides this customer from new bookings. Booking and payment history remain available. Customers with active bookings cannot be archived.</p>
      {message ? <p role="alert">{message}</p> : null}
    </Modal>
  </>;
}
