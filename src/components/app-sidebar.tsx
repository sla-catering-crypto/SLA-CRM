"use client";

import Link from "next/link";
import { useState } from "react";
import { SideNav, SideNavItems, SideNavLink, SideNavMenu, SideNavMenuItem } from "@carbon/react";
import { Calendar, Currency, Dashboard, Document, Report, Settings, UserMultiple } from "@carbon/icons-react";
import { usePathname } from "next/navigation";
import type { ComponentType, MouseEventHandler, RefObject } from "react";
import type { AppRole } from "@/lib/auth/permissions";
import { canSeeDestination, primaryNavigation, type NavigationGroup } from "@/lib/navigation/registry";

const icons: Record<NavigationGroup["icon"], ComponentType> = {
  dashboard: Dashboard,
  customers: UserMultiple,
  bookings: Calendar,
  staff: UserMultiple,
  finance: Currency,
  reports: Report,
  documents: Document,
  settings: Settings,
};

interface AppSidebarProps {
  roleCode: AppRole;
  permissions: readonly string[];
  expanded: boolean;
  isCompact: boolean;
  onNavigate: () => void;
  onOverlayClick: MouseEventHandler<HTMLDivElement>;
  navRef: RefObject<HTMLElement | null>;
}

export function AppSidebar({ roleCode, permissions, expanded, isCompact, onNavigate, onOverlayClick, navRef }: AppSidebarProps) {
  const pathname = usePathname();
  const activeHref = primaryNavigation.flatMap((group) => group.destinations)
    .filter((item) => canSeeDestination(item, permissions, roleCode) && (pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`))))
    .sort((left, right) => right.href.length - left.href.length)[0]?.href;
  const currentGroup = primaryNavigation.find((group) => group.destinations.some((item) => canSeeDestination(item, permissions, roleCode) && (pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`)))))?.id ?? null;
  const [manualOpenGroup, setManualOpenGroup] = useState<{ path: string; id: string | null }>({ path: pathname, id: currentGroup });
  const openGroup = manualOpenGroup.path === pathname ? manualOpenGroup.id : currentGroup;

  function handleGroupClick(groupId: string, event: React.MouseEvent<HTMLElement>) {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(".cds--side-nav__submenu");
    if (!button) return;
    const wasExpanded = button.getAttribute("aria-expanded") === "true";
    setManualOpenGroup({ path: pathname, id: openGroup === groupId && wasExpanded ? null : groupId });
  }

  return (
    <SideNav aria-label="Primary navigation" ref={navRef} expanded={expanded} isPersistent={!isCompact} isRail={!isCompact && !expanded} addMouseListeners={false} addFocusListeners={false} onOverlayClick={onOverlayClick} className="app-sidebar">
      <SideNavItems isSideNavExpanded={expanded}>
        {primaryNavigation.map((group) => {
          const available = group.destinations.filter((item) => canSeeDestination(item, permissions, roleCode));
          if (!available.length) return null;
          const Icon = icons[group.icon];
          if (group.id === "dashboard" || group.id === "settings") {
            const href = available[0].href;
            const active = group.id === "dashboard" ? pathname === "/" : pathname.startsWith("/settings");
            return <SideNavLink key={group.id} as={Link} href={href} prefetch={false} isActive={active} isSideNavExpanded={expanded} renderIcon={Icon} aria-label={group.label} title={!isCompact && !expanded ? group.label : undefined} onClick={onNavigate}>{group.label}</SideNavLink>;
          }
          if (available.length === 1 && group.id === "staff") {
            const item = available[0];
            return <SideNavLink key={group.id} as={Link} href={item.href} prefetch={false} isActive={pathname.startsWith("/outside-vanta/staff-payments")} isSideNavExpanded={expanded} renderIcon={Icon} aria-label={group.label} title={!isCompact && !expanded ? group.label : undefined} onClick={onNavigate}>{group.label}</SideNavLink>;
          }
          return <SideNavMenu key={`${group.id}-${openGroup ?? "closed"}`} title={group.label} renderIcon={Icon} isActive={available.some((item) => item.href === activeHref)} defaultExpanded={openGroup === group.id} isSideNavExpanded={expanded} onClick={(event) => handleGroupClick(group.id, event)}>
            {available.map((item) => <SideNavMenuItem key={item.id} as={Link} href={item.href} prefetch={false} isActive={item.href === activeHref} onClick={onNavigate}>{item.label}</SideNavMenuItem>)}
          </SideNavMenu>;
        })}
      </SideNavItems>
    </SideNav>
  );
}
