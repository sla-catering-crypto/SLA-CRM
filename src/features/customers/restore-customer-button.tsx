"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, InlineNotification } from "@carbon/react";
import { restoreArchivedCustomer } from "./actions";

export function RestoreCustomerButton({ customerId, revision }: { customerId: string; revision: number }) {
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  function restore() {
    const requestId = crypto.randomUUID();
    startTransition(async () => {
      try {
        const result = await restoreArchivedCustomer(customerId, revision, requestId);
        setMessage(result.message);
        setFailed(!result.ok);
        if (result.ok) router.refresh();
      } catch { setFailed(true); setMessage("Customer restoration could not be confirmed. Review its current status before retrying."); }
    });
  }
  return <div className="recycle-bin__restore">
    <Button size="sm" kind="tertiary" disabled={pending} onClick={restore}>{pending ? "Restoring…" : "Restore customer"}</Button>
    {message ? <InlineNotification kind={failed ? "error" : "success"} lowContrast hideCloseButton title={failed ? "Restore unavailable" : "Customer restored"} subtitle={message} /> : null}
  </div>;
}
