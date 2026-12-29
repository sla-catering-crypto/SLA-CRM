"use client";

import { useEffect, useState } from "react";
import { Button, InlineNotification } from "@carbon/react";
import { ArrowRight, Renew } from "@carbon/icons-react";
import Link from "next/link";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export function PwaStatus() {
  const [updateReady, setUpdateReady] = useState(false);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      (window as Window & { slaInstallPrompt?: InstallPrompt }).slaInstallPrompt = event as InstallPrompt;
      window.dispatchEvent(new CustomEvent("sla-install-available", { detail: event }));
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    const onDirtyChange = () => setUnsaved(Boolean(document.querySelector('form[data-sla-unsaved="true"]')));
    window.addEventListener("sla-form-dirty-change", onDirtyChange);
    onDirtyChange();
    if (!("serviceWorker" in navigator)) return () => { window.removeEventListener("beforeinstallprompt", onInstallPrompt); window.removeEventListener("sla-form-dirty-change", onDirtyChange); };
    let active = true;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((nextRegistration) => {
      if (!active) return;
      setRegistration(nextRegistration);
      if (nextRegistration.waiting && navigator.serviceWorker.controller) setUpdateReady(true);
      nextRegistration.addEventListener("updatefound", () => {
        const worker = nextRegistration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) setUpdateReady(true);
        });
      });
      void nextRegistration.update().catch(() => undefined);
    }).catch(() => undefined);
    return () => { active = false; window.removeEventListener("beforeinstallprompt", onInstallPrompt); window.removeEventListener("sla-form-dirty-change", onDirtyChange); };
  }, []);

  if (!updateReady || dismissed) return null;
  return <div className="pwa-update" role="status">
    <InlineNotification
      kind={unsaved ? "warning" : "info"}
      lowContrast
      hideCloseButton
      title={unsaved ? "Save your unsaved form before updating" : "An application update is ready"}
      subtitle={unsaved ? "The update will wait while this page has unsaved form changes." : "Your current screen will stay open. Save any work, activate the update, then refresh when you are ready."}
    />
    <div className="pwa-update__actions"><Button kind="primary" size="sm" renderIcon={ArrowRight} onClick={() => {
      if (document.querySelector('form[data-sla-unsaved="true"]')) { setUnsaved(true); return; }
      registration?.waiting?.postMessage({ type: "SKIP_WAITING" });
      setUpdateReady(false);
    }}>Activate update</Button><Button kind="ghost" size="sm" onClick={() => setDismissed(true)}>Later</Button></div>
    <Link className="pwa-update__refresh" href="/settings/install"><Renew size={16} /> Update details</Link>
  </div>;
}
