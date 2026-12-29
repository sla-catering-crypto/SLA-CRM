"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, InlineNotification, Tile } from "@carbon/react";
import { Download, Renew } from "@carbon/icons-react";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function subscribePrompt(onChange: () => void) {
  window.addEventListener("sla-install-available", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    window.removeEventListener("sla-install-available", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

function getPrompt() {
  return (window as Window & { slaInstallPrompt?: InstallPrompt }).slaInstallPrompt ?? null;
}

function subscribeInstalled(onChange: () => void) {
  const displayMode = window.matchMedia("(display-mode: standalone)");
  displayMode.addEventListener("change", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    displayMode.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

function getInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
}

export function InstallPanel() {
  const prompt = useSyncExternalStore(subscribePrompt, getPrompt, () => null);
  const installed = useSyncExternalStore(subscribeInstalled, getInstalled, () => false);
  const [dismissed, setDismissed] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const onInstalled = () => setMessage("SLA CRM is installed on this device.");
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const result = await prompt.userChoice;
    setMessage(result.outcome === "accepted" ? "Installation accepted. Follow the browser prompts to finish." : "Installation was dismissed. You can start it again from your browser menu.");
    (window as Window & { slaInstallPrompt?: InstallPrompt }).slaInstallPrompt = undefined;
    window.dispatchEvent(new Event("sla-install-available"));
  };

  return <div className="install-panel">
    <Tile className="install-panel__status">
      <h2>Installation status</h2>
      <p>{installed ? "SLA CRM is running as an installed application." : prompt ? "This browser offers a native install prompt." : "Use the browser instructions below. Some browsers do not expose a native install button."}</p>
      {!installed && prompt && !dismissed ? <div className="install-panel__actions"><Button renderIcon={Download} onClick={() => void install()}>Install SLA CRM</Button><Button kind="ghost" onClick={() => setDismissed(true)}>Not now</Button></div> : null}
      {installed ? <p className="install-panel__installed">Installed mode detected</p> : null}
      {message ? <p role="status">{message}</p> : null}
    </Tile>
    {!installed ? <InlineNotification kind="info" lowContrast hideCloseButton title="Install from your browser" subtitle="The exact menu wording varies by browser version. Installation requires a secure HTTPS site, except for localhost development." /> : null}
    <section className="install-instructions" aria-labelledby="install-instructions-heading">
      <h2 id="install-instructions-heading">Install instructions</h2>
      <div className="install-instructions__grid">
        <Tile><h3>Android · Chrome</h3><p>Open the browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. Confirm the browser prompt.</p></Tile>
        <Tile><h3>Desktop · Chrome</h3><p>Choose the install icon in the address bar when shown, or open the browser menu and choose <strong>Install SLA CRM</strong>.</p></Tile>
        <Tile><h3>Microsoft Edge</h3><p>Open <strong>Apps</strong> in the browser menu, then choose <strong>Install this site as an app</strong>.</p></Tile>
        <Tile><h3>iPhone · Safari</h3><p>Tap <strong>Share</strong>, choose <strong>Add to Home Screen</strong>, then confirm. iOS Safari uses this manual flow.</p></Tile>
        <Tile><h3>Other browsers</h3><p>Look for <strong>Install</strong> or <strong>Add to Home Screen</strong> in the browser menu. If it is absent, use SLA CRM in the browser.</p></Tile>
      </div>
    </section>
    <section className="install-update" aria-labelledby="install-update-heading">
      <h2 id="install-update-heading">Application version</h2>
      <p>Version 0.1.0 · Updates are offered in the app and never refresh the current screen automatically.</p>
      <Button kind="tertiary" renderIcon={Renew} onClick={() => window.location.reload()}>Refresh this screen</Button>
    </section>
  </div>;
}
