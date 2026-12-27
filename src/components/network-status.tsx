"use client";

import { useEffect, useState } from "react";
import { InlineNotification } from "@carbon/react";

export function NetworkStatus() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (online) return null;
  return (
    <div className="network-status" role="status" aria-live="polite">
      <InlineNotification
        kind="warning"
        lowContrast
        hideCloseButton
        title="You are offline"
        subtitle="Some local form fields may be recoverable on this device. No payment or financial writes are queued."
      />
    </div>
  );
}
