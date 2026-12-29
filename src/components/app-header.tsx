"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Header, HeaderGlobalAction, HeaderGlobalBar, HeaderMenuButton, HeaderName, MenuItem, SkipToContent } from "@carbon/react";
import { Logout, Moon, Search as SearchIcon, Sun } from "@carbon/icons-react";
import { useTheme } from "@/features/theme/theme-provider";
import { deleteSafeDraft } from "@/features/drafts/indexed-db";
import { logout } from "@/lib/auth/actions";
import type { RefObject } from "react";
import type { AppRole } from "@/lib/auth/permissions";
import { destinationForPath } from "@/lib/navigation/registry";
import { disablePushOnLogoutAction } from "@/features/notifications/actions";
import { NotificationDrawer, type NotificationPreview } from "@/features/notifications/notification-drawer";
import { GlobalRouteSearch } from "./global-route-search";
import { QuickCreateMenu } from "./quick-create-menu";
import { ClientMenuButton } from "./client-menu-button";

interface AppHeaderProps {
  identityKey: string;
  displayName: string;
  roleCode: AppRole;
  permissions: readonly string[];
  unreadCount: number;
  notificationsPreview: NotificationPreview[];
  navigationOpen: boolean;
  compactNavigationOpen: boolean;
  onNavigationToggle: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}

export function AppHeader({ identityKey, displayName, roleCode, permissions, unreadCount, notificationsPreview, navigationOpen, compactNavigationOpen, onNavigationToggle, menuButtonRef }: AppHeaderProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [mobileSearchPath, setMobileSearchPath] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const activeDestination = destinationForPath(pathname, permissions, roleCode);
  const mobileSearchOpen = mobileSearchPath === pathname;

  const signOut = async () => {
    try {
      const registration = await navigator.serviceWorker?.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await disablePushOnLogoutAction(subscription.endpoint);
        await subscription.unsubscribe();
      }
    } catch { /* Logging out must remain available if push is unavailable. */ }
    try { await deleteSafeDraft(identityKey); } catch { /* Browser may deny local storage. */ }
    try { window.localStorage.removeItem(`sla-crm.safe-draft-opt-in.v1.${identityKey}`); } catch { /* Browser may deny local storage. */ }
    await logout();
  };

  return <Header aria-label="SLA CRM" className="app-header">
    <SkipToContent href="#main-content">Skip to main content</SkipToContent>
    <HeaderMenuButton ref={menuButtonRef} aria-label={navigationOpen ? "Close navigation" : "Open navigation"} aria-expanded={navigationOpen} isActive={navigationOpen} onClick={onNavigationToggle} />
    <HeaderName href="/" prefix="SLA" aria-label="SLA CRM dashboard" inert={compactNavigationOpen}>CRM</HeaderName>
    <span className="app-header__context" aria-current="page">{activeDestination?.label ?? ""}</span>
    <div className={`app-header__search${mobileSearchOpen ? " app-header__search--mobile-open" : ""}`} inert={compactNavigationOpen}>
      <GlobalRouteSearch permissions={permissions} roleCode={roleCode} />
    </div>
    <HeaderGlobalBar inert={compactNavigationOpen}>
      <HeaderGlobalAction className="app-header__mobile-search" aria-label={mobileSearchOpen ? "Close page search" : "Search pages"} aria-expanded={mobileSearchOpen} onClick={() => setMobileSearchPath(mobileSearchOpen ? null : pathname)}>
        <SearchIcon size={20} />
      </HeaderGlobalAction>
      <QuickCreateMenu permissions={permissions} roleCode={roleCode} compact />
      <NotificationDrawer unreadCount={unreadCount} preview={notificationsPreview} />
      <ClientMenuButton className="app-header__profile-menu" label={displayName.trim().slice(0, 2).toLocaleUpperCase("en-IN") || "Profile"} kind="ghost" size="sm" menuAlignment="bottom-end" aria-label={`Profile menu for ${displayName}`} title={displayName}>
        <MenuItem label="My profile" onClick={() => router.push("/settings/profile")} />
        <MenuItem label={resolvedTheme === "g10" ? "Switch to dark theme" : "Switch to light theme"} renderIcon={resolvedTheme === "g10" ? Moon : Sun} onClick={() => toggleTheme()} />
        {roleCode === "super_admin" ? <MenuItem label="Settings" onClick={() => router.push("/settings")} /> : null}
        <MenuItem label="Session security" onClick={() => router.push("/settings/sessions")} />
        <MenuItem label="Sign out" renderIcon={Logout} onClick={() => void signOut()} />
      </ClientMenuButton>
    </HeaderGlobalBar>
  </Header>;
}
