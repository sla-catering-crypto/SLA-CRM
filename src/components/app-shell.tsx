"use client";

import { useEffect, useRef, useState } from "react";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { WorkspaceModuleNavigation } from "./finance-module-navigation";
import { MobileBottomNavigation } from "./mobile-bottom-navigation";
import { NetworkStatus } from "./network-status";
import { PwaStatus } from "@/features/pwa/pwa-status";
import type { NotificationPreview } from "@/features/notifications/notification-drawer";
import type { AppRole } from "@/lib/auth/permissions";

export function AppShell({ children, identityKey, displayName, roleCode, permissions, unreadCount, notificationsPreview }: Readonly<{ children: React.ReactNode; identityKey: string; displayName: string; roleCode: AppRole; permissions: readonly string[]; unreadCount: number; notificationsPreview: NotificationPreview[] }>) {
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const navigationPreferenceLoaded = useRef(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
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
    const viewport = window.visualViewport;
    if (!viewport) return;
    const syncKeyboard = () => {
      const open = window.innerHeight - viewport.height > 140;
      setKeyboardOpen(open);
      document.documentElement.style.setProperty("--sla-viewport-height", `${viewport.height}px`);
      if (open && document.activeElement?.matches("input,textarea,select")) {
        window.requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: "nearest" }));
      }
    };
    syncKeyboard();
    viewport.addEventListener("resize", syncKeyboard);
    viewport.addEventListener("scroll", syncKeyboard);
    return () => {
      viewport.removeEventListener("resize", syncKeyboard);
      viewport.removeEventListener("scroll", syncKeyboard);
      document.documentElement.style.removeProperty("--sla-viewport-height");
    };
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const stored = window.localStorage.getItem(`sla-crm.navigation-expanded.v1.${identityKey}`);
        if (stored === "true" || stored === "false") setDesktopExpanded(stored === "true");
      } catch { /* Navigation preference remains usable if local storage is unavailable. */ }
      navigationPreferenceLoaded.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [identityKey]);

  useEffect(() => {
    if (!navigationPreferenceLoaded.current) return;
    try { window.localStorage.setItem(`sla-crm.navigation-expanded.v1.${identityKey}`, String(desktopExpanded)); }
    catch { /* Navigation preference remains usable if local storage is unavailable. */ }
  }, [desktopExpanded, identityKey]);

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
    <div className={`app-shell${desktopExpanded ? " app-shell--desktop-expanded" : " app-shell--desktop-collapsed"}${drawerOpen ? " app-shell--overlay-open" : ""}${keyboardOpen ? " app-shell--keyboard-open" : ""}`}>
      <AppHeader identityKey={identityKey} displayName={displayName} roleCode={roleCode} permissions={permissions} unreadCount={unreadCount} notificationsPreview={notificationsPreview} navigationOpen={navigationOpen} compactNavigationOpen={isCompact && drawerOpen} menuButtonRef={menuButtonRef} onNavigationToggle={() => {
        if (isCompact) setDrawerOpen((open) => !open);
        else setDesktopExpanded((expanded) => !expanded);
      }} />
        <AppSidebar
        roleCode={roleCode}
        permissions={permissions}
        expanded={navigationOpen}
        isCompact={isCompact}
        navRef={navRef}
        onNavigate={() => { if (isCompact) closeDrawer(); }}
        onOverlayClick={closeDrawer}
      />
      <div className="app-shell__body" inert={isCompact && drawerOpen}>
        <WorkspaceModuleNavigation permissions={permissions} roleCode={roleCode} />
        <PwaStatus />
        <NetworkStatus />
        <main id="main-content" tabIndex={-1}>{children}</main>
      </div>
      <MobileBottomNavigation permissions={permissions} roleCode={roleCode} />
    </div>
  );
}
