"use client";

import { useEffect, useRef, useState } from "react";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { NetworkStatus } from "./network-status";

export function AppShell({ children, identityKey, displayName }: Readonly<{ children: React.ReactNode; identityKey: string; displayName: string }>) {
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 65.99rem)");
    const sync = () => {
      setIsCompact(media.matches);
      setDrawerOpen(false);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isCompact || !drawerOpen) return;
    const nav = navRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    nav?.querySelector<HTMLElement>("a[href]")?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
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
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isCompact, drawerOpen]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    menuButtonRef.current?.focus();
  };
  const navigationOpen = isCompact ? drawerOpen : desktopExpanded;
  return (
    <div className={`app-shell${desktopExpanded ? " app-shell--desktop-expanded" : " app-shell--desktop-collapsed"}${drawerOpen ? " app-shell--overlay-open" : ""}`}>
      <AppHeader identityKey={identityKey} displayName={displayName} navigationOpen={navigationOpen} compactNavigationOpen={isCompact && drawerOpen} menuButtonRef={menuButtonRef} onNavigationToggle={() => {
        if (isCompact) setDrawerOpen((open) => !open);
        else setDesktopExpanded((expanded) => !expanded);
      }} />
      <AppSidebar
        expanded={navigationOpen}
        isCompact={isCompact}
        navRef={navRef}
        onNavigate={() => { if (isCompact) closeDrawer(); }}
        onOverlayClick={closeDrawer}
      />
      <div className="app-shell__body" inert={isCompact && drawerOpen}>
        <NetworkStatus />
        <main id="main-content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
