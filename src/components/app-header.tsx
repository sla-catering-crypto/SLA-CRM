"use client";

import { Header, HeaderGlobalAction, HeaderGlobalBar, HeaderMenuButton, HeaderName, SkipToContent } from "@carbon/react";
import { Moon, Sun } from "@carbon/icons-react";
import { useTheme } from "@/features/theme/theme-provider";
import type { RefObject } from "react";

interface AppHeaderProps {
  navigationOpen: boolean;
  onNavigationToggle: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}

export function AppHeader({ navigationOpen, onNavigationToggle, menuButtonRef }: AppHeaderProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const nextTheme = resolvedTheme === "g10" ? "dark" : "light";

  return (
    <Header aria-label="SLA CRM">
      <SkipToContent href="#main-content">Skip to main content</SkipToContent>
      <HeaderMenuButton
        ref={menuButtonRef}
        aria-label={navigationOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={navigationOpen}
        isActive={navigationOpen}
        onClick={onNavigationToggle}
      />
      <HeaderName href="/" prefix="SLA" aria-label="SLA CRM dashboard">
        CRM
      </HeaderName>
      <HeaderGlobalBar>
        <HeaderGlobalAction aria-label={`Switch to ${nextTheme} theme`} onClick={toggleTheme}>
          {resolvedTheme === "g10" ? <Moon size={20} /> : <Sun size={20} />}
        </HeaderGlobalAction>
        <div className="app-header__profile" aria-label="Synthetic demo profile">
          <span className="app-header__profile-name">Demo owner</span>
          <span className="app-header__avatar" aria-hidden="true">DO</span>
        </div>
      </HeaderGlobalBar>
    </Header>
  );
}
