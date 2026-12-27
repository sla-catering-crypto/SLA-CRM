"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, InlineNotification, Tag } from "@carbon/react";
import { formatDate, formatTime } from "@/lib/format/india";
import { installInitialBusinessPolicy, verifyBusinessPolicy } from "./policy-actions";
import type { BusinessPolicyStatus } from "./policy-types";

export function PolicyStatusPanel({ initialStatus, loadError, accountCounts }: {
  initialStatus: BusinessPolicyStatus | null;
  loadError: string | null;
  accountCounts: { cash: number; bank: number; upi: number };
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [message, setMessage] = useState(loadError ?? "");
  const [failed, setFailed] = useState(Boolean(loadError));
  const [busy, setBusy] = useState(false);

  const run = async (operation: "verify" | "install") => {
    setBusy(true);
    try {
      const result = operation === "verify" ? await verifyBusinessPolicy() : await installInitialBusinessPolicy();
      setStatus(result.status);
      setMessage(result.message);
      setFailed(!result.ok);
      router.refresh();
    } catch {
      setMessage("Policy status could not be confirmed. Check the connection and refresh configuration.");
      setFailed(true);
    } finally { setBusy(false); }
  };

  const verified = status?.verification_status === "verified";
  const installable = status?.installation_status === "installed" && status.verification_status === "no_effective_policy";
  return <section className="policy-status-panel" aria-labelledby="policy-status-title">
    <div className="business-policy-editor__section">
      <h3 id="policy-status-title">Policy installation and verification</h3>
      <p>Installation and active-version checks come from the hosted database. Booking confirmation stays guarded by the database policy check.</p>
      <dl className="policy-status-panel__details">
        <div><dt>Installation</dt><dd>{status?.installation_status === "installed" ? "Installed" : status?.installation_status === "missing" ? "Migration missing" : "Unable to verify"}</dd></div>
        <div><dt>Verification</dt><dd><Tag type={verified ? "green" : "warm-gray"}>{verified ? "Verified" : status?.verification_status?.replaceAll("_", " ") ?? "Unavailable"}</Tag></dd></div>
        <div><dt>Active version</dt><dd>{status?.active_version ?? "—"}</dd></div>
        <div><dt>Effective date</dt><dd>{status?.effective_at ? formatDate(status.effective_at) : "—"}</dd></div>
        <div><dt>Last modified</dt><dd>{status?.updated_at ? `${formatDate(status.updated_at)} ${formatTime(status.updated_at)} IST` : "—"}</dd></div>
        <div><dt>Modified by</dt><dd>{status?.updated_by ? status.updated_by_name || "Super Admin" : status?.active_version ? "Initial approved policy" : "—"}</dd></div>
        <div><dt>Available methods</dt><dd>{status?.allowed_payment_methods.length ? status.allowed_payment_methods.map((method) => method === "bank_transfer" ? "Bank Transfer" : method === "upi" ? "UPI" : "Cash").join(", ") : "Unavailable"}</dd></div>
      </dl>
      {status?.missing_configuration.length ? <div><strong>Needs attention</strong><ul>{status.missing_configuration.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      {message ? <InlineNotification kind={failed ? "warning" : "success"} lowContrast hideCloseButton title={failed ? "Policy needs attention" : "Policy verified"} subtitle={message} /> : null}
      <div className="booking-form__actions">
        {installable ? <Button type="button" onClick={() => void run("install")} disabled={busy}>{busy ? "Installing…" : "Install initial approved policy"}</Button> : null}
        <Button type="button" kind="tertiary" onClick={() => void run("verify")} disabled={busy}>{busy ? "Checking…" : "Verify policy"}</Button>
        <Button type="button" kind="ghost" onClick={() => void run("verify")} disabled={busy}>Refresh configuration</Button>
      </div>
      {!status || status.installation_status === "missing" ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Policy verification migration unavailable" subtitle="Check the Phase 3.12 and 3.13 migration history, then apply the reviewed SQL Editor stages in order." /> : null}
    </div>
    <div className="business-policy-editor__section">
      <h3>Payment account availability</h3>
      <ul>
        <li>{accountCounts.cash ? `${accountCounts.cash} cash account(s) configured.` : "No cash account configured."} <Link href="/settings/payment-accounts?tab=cash">Add Cash Account</Link></li>
        <li>{accountCounts.bank ? `${accountCounts.bank} bank account(s) configured.` : "No bank account configured."} <Link href="/settings/payment-accounts?tab=bank">Add Bank Account</Link></li>
        <li>{accountCounts.upi ? `${accountCounts.upi} UPI account(s) configured.` : "No UPI ID configured."} <Link href="/settings/payment-accounts?tab=upi">Add UPI Account</Link></li>
      </ul>
    </div>
  </section>;
}
