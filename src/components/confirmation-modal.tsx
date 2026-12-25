"use client";

import { Modal } from "@carbon/react";

export function ConfirmationModal({
  open,
  heading,
  body,
  confirmLabel = "Confirm",
  onCancel,
  onConfirm,
}: Readonly<{
  open: boolean;
  heading: string;
  body: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  return <Modal
    open={open}
    modalHeading={heading}
    modalLabel="Please confirm"
    primaryButtonText={confirmLabel}
    secondaryButtonText="Cancel"
    danger
    onRequestClose={onCancel}
    onRequestSubmit={onConfirm}
  ><p>{body}</p></Modal>;
}
