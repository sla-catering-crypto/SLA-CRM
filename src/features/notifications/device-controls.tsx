"use client";

import { useState } from "react";
import { Button, InlineNotification } from "@carbon/react";
import { Notification as NotificationIcon, NotificationOff } from "@carbon/icons-react";
import { queueTestPushAction, registerPushSubscriptionAction } from "./actions";
import { pushAvailability } from "./push-support";

function decodeKey(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const base64 = padded.replaceAll("-", "+").replaceAll("_", "/");
  const bytes = window.atob(base64);
  return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
}

export function DeviceControls({ publicKey, subscribed }: { publicKey: string; subscribed: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [active, setActive] = useState(subscribed);

  const subscribe = async () => {
    setBusy(true);
    setMessage("");
    try {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const currentPermission: NotificationPermission | "unsupported" = supported ? window.Notification.permission : "unsupported";
      const availability = pushAvailability({ supported, permission: currentPermission, publicKey });
      if (availability === "unsupported") throw new Error("This browser does not support Web Push. In-app notifications remain available.");
      if (availability === "permission-denied") throw new Error("Notifications are blocked in browser settings. In-app notifications remain available.");
      if (availability === "key-missing") throw new Error("Web Push is not configured on this deployment yet. In-app notifications remain available.");
      const permission = currentPermission === "default" ? await window.Notification.requestPermission() : currentPermission;
      if (permission !== "granted") throw new Error("Notifications were not allowed. In-app notifications remain available.");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) });
      const result = await registerPushSubscriptionAction(subscription.toJSON(), navigator.userAgent);
      if (!result.ok) throw new Error(result.message);
      setActive(true);
      setMessage(result.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Device registration failed.");
    } finally { setBusy(false); }
  };

  const test = async () => {
    setBusy(true);
    try { const result = await queueTestPushAction(); setMessage(result.message); }
    catch { setMessage("The test notification could not be confirmed. Check notification history before retrying."); }
    finally { setBusy(false); }
  };

  return <div className="device-controls">
    {message ? <InlineNotification kind={message.includes("queued") || message.includes("registered") ? "success" : "warning"} lowContrast hideCloseButton title="Device notification status" subtitle={message} /> : null}
    {!active ? <Button kind="primary" renderIcon={NotificationIcon} disabled={busy} onClick={() => void subscribe()}>{busy ? "Registering…" : "Enable notifications on this device"}</Button> : <Button kind="tertiary" renderIcon={NotificationOff} disabled={busy} onClick={() => void test()}>Send test notification</Button>}
  </div>;
}
