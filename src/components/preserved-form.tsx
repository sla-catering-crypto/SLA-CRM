"use client";

import { useRef, type ComponentProps } from "react";

/** React resets uncontrolled fields when an action returns, including validation
 * failures. Keep entered values until the user explicitly chooses a reset. */
export function PreservedForm({ onReset, onClickCapture, ...props }: ComponentProps<"form">) {
  const explicitReset = useRef(false);
  return <form {...props} onClickCapture={(event) => {
    explicitReset.current = Boolean((event.target as HTMLElement).closest('button[type="reset"],input[type="reset"]'));
    onClickCapture?.(event);
  }} onReset={(event) => {
    if (!explicitReset.current) event.preventDefault();
    explicitReset.current = false;
    onReset?.(event);
  }} />;
}
