"use client";

import { Header, HeaderGlobalAction, HeaderGlobalBar, HeaderMenuButton, HeaderName, SkipToContent } from "@carbon/react";
import { Logout, Moon, Sun } from "@carbon/icons-react";
import { useTheme } from "@/features/theme/theme-provider";
import { deleteSafeDraft } from "@/features/drafts/indexed-db";
import { logout } from "@/lib/auth/actions";
import type { RefObject } from "react";

interface AppHeaderProps {
  identityKey: string;
  displayName: string;
  navigationOpen: boolean;
  compactNavigationOpen: boolean;
  onNavigationToggle: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}

export function AppHeader({ identityKey, displayName, navigationOpen, compactNavigationOpen, onNavigationToggle, menuButtonRef }: AppHeaderProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const nextTheme = resolvedTheme === "g10" ? "dark" : "light";
  const signOut = async () => {
    try { await deleteSafeDraft(identityKey); } catch { /* Browser may deny local storage. */ }
    try { window.localStorage.removeItem(`sla-crm.safe-draft-opt-in.v1.${identityKey}`); } catch { /* Browser may deny local storage. */ }
    await logout();
  };

  return (
    <Header aria-label="SLA CRM" className="app-header">
      <SkipToContent href="#main-content">Skip to main content</SkipToContent>
      <HeaderMenuButton
        ref={menuButtonRef}
        aria-label={navigationOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={navigationOpen}
        isActive={navigationOpen}
        onClick={onNavigationToggle}
      />
      <HeaderName href="/" prefix="SLA" aria-label="SLA CRM dashboard" inert={compactNavigationOpen}>
        CRM
      </HeaderName>
      <HeaderGlobalBar inert={compactNavigationOpen}>
        <HeaderGlobalAction aria-label={`Switch to ${nextTheme} theme`} onClick={toggleTheme}>
          {resolvedTheme === "g10" ? <Moon size={20} /> : <Sun size={20} />}
        </HeaderGlobalAction>
        <div className="app-header__profile" aria-label="Signed in profile">
          <span className="app-header__profile-name">{displayName}</span>
          <span className="app-header__avatar" aria-hidden="true">{displayName.slice(0, 2).toUpperCase()}</span>
        </div>
        <HeaderGlobalAction aria-label="Sign out" onClick={() => void signOut()}><Logout size={20} /></HeaderGlobalAction>
      </HeaderGlobalBar>
    </Header>
  );
}
