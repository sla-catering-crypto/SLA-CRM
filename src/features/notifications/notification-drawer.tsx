"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Notification } from "@carbon/icons-react";

export type NotificationPreview = { id: string; title: string; message: string; created_at: string; read_at: string | null };

export function NotificationDrawer({ unreadCount, preview }: { unreadCount: number; preview: NotificationPreview[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); };
  }, []);
  return <div className="notification-drawer" ref={root}>
    <button className="app-header__notification" type="button" aria-label={`Notifications, ${unreadCount} unread`} aria-expanded={open} aria-controls="notification-drawer-panel" onClick={() => setOpen((value) => !value)}>
      <Notification size={20} /><span aria-hidden="true">Notifications</span>{unreadCount > 0 ? <span className="app-header__notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
    </button>
    {open ? <section className="notification-drawer__panel" id="notification-drawer-panel" aria-label="Recent notifications">
      <div className="notification-drawer__heading"><h2>Notifications</h2><span>{unreadCount} unread</span></div>
      {!preview.length ? <p>No recent notifications.</p> : <ul>{preview.map((item) => <li key={item.id} className={item.read_at ? "" : "notification-drawer__unread"}><Link href="/notifications" onClick={() => setOpen(false)}><strong>{item.title}</strong><span>{item.message}</span></Link></li>)}</ul>}
      <Link className="cds--btn cds--btn--tertiary cds--btn--sm" href="/notifications" onClick={() => setOpen(false)}>Open notification centre</Link>
    </section> : null}
  </div>;
}
