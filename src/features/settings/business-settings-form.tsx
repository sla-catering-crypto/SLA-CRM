"use client";

import { useActionState } from "react";
import { Button, InlineNotification, TextInput } from "@carbon/react";
import { updateBusinessName } from "./business-settings-action";

export function BusinessSettingsForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(updateBusinessName, { message: "", ok: false });
  return <form action={action} className="auth-form">
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} title={state.message} lowContrast hideCloseButton /> : null}
    <TextInput id="business-name" name="business_name" labelText="Business name" defaultValue={name} required maxLength={160} />
    <Button type="submit" disabled={pending}>Save business name</Button>
  </form>;
}
