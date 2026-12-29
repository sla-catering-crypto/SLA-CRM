"use client";

import { useEffect, useRef, useState } from "react";
import { Button, InlineNotification } from "@carbon/react";

export function NetworkStatus() {
  const [online, setOnline] = useState(true);
  const [reconnected, setReconnected] = useState(false);
  const previousOnline = useRef<boolean | null>(null);

  useEffect(() => {
    const update = () => {
      const nextOnline = navigator.onLine;
      if (previousOnline.current === false && nextOnline) setReconnected(true);
      if (!nextOnline) setReconnected(false);
      setOnline(nextOnline);
      previousOnline.current = nextOnline;
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (!reconnected) return;
    const timeout = window.setTimeout(() => setReconnected(false), 4000);
    return () => window.clearTimeout(timeout);
  }, [reconnected]);

  if (online && !reconnected) return null;
  if (reconnected) return <div className="network-status" role="status" aria-live="polite"><InlineNotification kind="success" lowContrast hideCloseButton title="Connection restored" subtitle="Review any unsaved form before continuing. No financial write was queued." /><Button kind="ghost" size="sm" onClick={() => setReconnected(false)}>Dismiss</Button></div>;
  return (
    <div className="network-status" role="status" aria-live="polite">
      <InlineNotification
        kind="warning"
        lowContrast
        hideCloseButton
        title="You are offline"
        subtitle="Reconnect to load private records or save changes. No payment or financial writes are queued."
      />
      <Button kind="tertiary" size="sm" onClick={() => window.location.reload()}>Try again</Button>
    </div>
  );
}
