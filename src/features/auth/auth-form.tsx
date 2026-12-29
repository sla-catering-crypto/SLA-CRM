"use client";

import { useSafeActionState } from "@/hooks/use-safe-action-state";

import { PreservedForm } from "@/components/preserved-form";


import { Button, InlineNotification, PasswordInput, TextInput } from "@carbon/react";
import type { AuthActionState } from "@/lib/auth/actions";

type Action = (state: AuthActionState, form: FormData) => Promise<AuthActionState>;

export function AuthForm({ action, mode }: { action: Action; mode: "login" | "forgot" | "reset" }) {
  const [state, formAction, pending] = useSafeActionState(action, { error: "" });
  return <PreservedForm action={formAction} className="auth-form">
    {state.error ? <InlineNotification kind={mode === "forgot" && state.error.startsWith("If") ? "success" : "error"} title={state.error} lowContrast hideCloseButton /> : null}
    {mode !== "reset" ? <TextInput id="auth-email" name="email" labelText="Email address" type="email" autoComplete="email" required /> : null}
    {mode !== "forgot" ? <PasswordInput id="auth-password" name={mode === "reset" ? "password" : "password"} labelText={mode === "reset" ? "New password" : "Password"} autoComplete={mode === "reset" ? "new-password" : "current-password"} required /> : null}
    {mode === "reset" ? <PasswordInput id="auth-confirm" name="confirm" labelText="Confirm new password" autoComplete="new-password" required /> : null}
    <Button type="submit" disabled={pending}>{mode === "login" ? "Sign in" : mode === "forgot" ? "Send recovery link" : "Update password"}</Button>
  </PreservedForm>;
}
