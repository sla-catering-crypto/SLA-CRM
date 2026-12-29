"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";


import { Button, InlineNotification } from "@carbon/react";
import { revokeOtherSessions } from "./session-actions";
import type { UserActionState } from "./actions";

export function SessionControls() {
  const [state, formAction, pending] = useSafeActionState(revokeOtherSessions, { ok: false, message: "" } satisfies UserActionState);
  return <PreservedForm action={formAction}>
    <p>This signs out other active sessions for your own account. The current browser stays signed in.</p>
    {state.message ? <InlineNotification kind={state.ok ? "success" : "error"} lowContrast hideCloseButton title={state.ok ? "Sessions updated" : "Session action failed"} subtitle={state.message} /> : null}
    <Button kind="danger--tertiary" type="submit" disabled={pending}>{pending ? "Revoking…" : "Sign out other sessions"}</Button>
  </PreservedForm>;
}
