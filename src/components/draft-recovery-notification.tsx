"use client";

import { Button, InlineNotification } from "@carbon/react";

export function DraftRecoveryNotification({
  state,
  onRestore,
  onDiscard,
}: Readonly<{
  state: "available" | "error" | "saved" | "storage-denied" | "none";
  onRestore: () => void;
  onDiscard: () => void;
}>) {
  if (state === "none") return null;
  if (state === "available") return <div className="draft-recovery" role="region" aria-label="Draft recovery">
    <InlineNotification kind="info" lowContrast hideCloseButton title="A safe session draft is available" subtitle="Only meal type, dates, times and plate counts were saved. Re-enter all contact, venue, menu, note and pricing details." />
    <div className="draft-recovery__actions"><Button kind="tertiary" onClick={onDiscard}>Discard draft</Button><Button onClick={onRestore}>Restore session details</Button></div>
  </div>;
  const error = state === "error" || state === "storage-denied";
  return <InlineNotification
    kind={error ? "warning" : "success"}
    lowContrast
    hideCloseButton
    title={state === "saved" ? "Safe draft saved on this device" : state === "storage-denied" ? "Browser storage is unavailable" : "Draft recovery could not be completed"}
    subtitle={state === "saved" ? "Sensitive booking details were not stored." : "You can continue working, but session recovery is not available. Nothing was sent to a server."}
  />;
}
