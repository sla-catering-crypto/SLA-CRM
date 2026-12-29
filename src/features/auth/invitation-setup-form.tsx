"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";


import { Button, InlineNotification, PasswordInput } from "@carbon/react";
import { acceptInvitation, type UserActionState } from "@/features/users/actions";

export function InvitationSetupForm({ invitationId }: Readonly<{ invitationId: string }>) {
  const [state, action, pending] = useSafeActionState(acceptInvitation, { ok: false, message: "" } satisfies UserActionState);
  return <PreservedForm action={action} className="auth-form">
    <input type="hidden" name="invitationId" value={invitationId} />
    <PasswordInput id="password" name="password" labelText="Create password" autoComplete="new-password" required minLength={12} maxLength={128} />
    <PasswordInput id="confirmPassword" name="confirmPassword" labelText="Confirm password" autoComplete="new-password" required minLength={12} maxLength={128} />
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Invitation accepted" : "Password setup failed"} subtitle={state.message} /> : null}
    <Button type="submit" disabled={pending}>{pending ? "Finishing setup…" : "Set password and accept"}</Button>
  </PreservedForm>;
}
