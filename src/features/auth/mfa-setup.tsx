"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, InlineNotification, TextInput } from "@carbon/react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { logout } from "@/lib/auth/actions";

export function MfaSetup({ hasVerifiedFactor }: { hasVerifiedFactor: boolean }) {
  const router = useRouter();
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function enroll() {
    setBusy(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const result = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "SLA CRM owner" });
      if (result.error || !result.data.totp) setError("Authenticator setup failed. Try again.");
      else { setFactorId(result.data.id); setQrCode(result.data.totp.qr_code); setSecret(result.data.totp.secret); }
    } catch {
      setError("Authenticator setup could not reach the service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const factors = factorId ? null : await supabase.auth.mfa.listFactors();
      if (factors?.error) throw new Error("factor lookup failed");
      const selected = factorId || factors?.data?.totp.find((factor) => factor.status === "verified")?.id;
      if (!selected || !/^\d{6}$/.test(code)) { setError("Enter a six-digit authenticator code."); return; }
      const challenge = await supabase.auth.mfa.challenge({ factorId: selected });
      if (challenge.error) { setError("Code challenge failed. Try again."); return; }
      const result = await supabase.auth.mfa.verify({ factorId: selected, challengeId: challenge.data.id, code });
      if (result.error) setError("The code was not accepted. Try a current code.");
      else { router.replace("/"); router.refresh(); }
    } catch {
      setError("Authenticator verification could not reach the service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-form">
    {error ? <InlineNotification kind="error" title={error} lowContrast hideCloseButton /> : null}
    {!hasVerifiedFactor && !factorId ? <Button disabled={busy} onClick={() => void enroll()}>Set up authenticator</Button> : null}
    {qrCode ? <><p>Scan this QR code in your authenticator app, then enter its six-digit code.</p>
      {/* Supabase Auth supplies this data URI. No external image request is made. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qrCode} alt="Authenticator setup QR code" width="192" height="192" />
      <p>Manual setup key: <code>{secret}</code></p></> : null}
    {hasVerifiedFactor || factorId ? <><TextInput id="mfa-code" labelText="Authenticator code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
      <Button disabled={busy || code.length !== 6} onClick={() => void verify()}>Verify code</Button></> : null}
    <form action={logout}><Button type="submit" kind="tertiary">Sign out</Button></form>
  </div>;
}
