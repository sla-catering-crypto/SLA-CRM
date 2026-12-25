"use client";

import { useEffect, useRef, useState } from "react";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { NetworkStatus } from "./network-status";

export function AppShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const [navigationOpen, setNavigationOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 65.99rem)");
    const sync = () => {
      setIsMobile(media.matches);
      setNavigationOpen(!media.matches);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isMobile || !navigationOpen) return;
    const nav = navRef.current;
    nav?.querySelector<HTMLElement>("a[href]")?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNavigationOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !nav) return;
      const focusable = Array.from(nav.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobile, navigationOpen]);

  const navOpen = navigationOpen;
  return (
    <div className={`app-shell${navOpen ? " app-shell--navigation-open" : " app-shell--navigation-collapsed"}${isMobile && navOpen ? " app-shell--mobile-navigation-open" : ""}`}>
      <AppHeader navigationOpen={navigationOpen} menuButtonRef={menuButtonRef} onNavigationToggle={() => setNavigationOpen((open) => !open)} />
      <AppSidebar
        expanded={navigationOpen}
        isMobile={isMobile}
        navRef={navRef}
        onNavigate={() => { if (isMobile) setNavigationOpen(false); }}
      />
      {isMobile && navigationOpen ? <button className="app-shell__scrim" aria-label="Close navigation" onClick={() => setNavigationOpen(false)} /> : null}
      <div className="app-shell__body">
        <NetworkStatus />
        <main id="main-content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
