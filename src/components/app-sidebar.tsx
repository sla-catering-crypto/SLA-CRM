"use client";

import Link from "next/link";
import { SideNav, SideNavItems, SideNavLink } from "@carbon/react";
import { Currency, Dashboard, Restaurant, Settings, UserMultiple } from "@carbon/icons-react";
import { usePathname } from "next/navigation";
import type { ComponentType, MouseEventHandler, RefObject } from "react";

interface NavigationItem {
  label: string;
  href: string;
  visible: boolean;
  icon?: ComponentType;
}

const navigationItems: NavigationItem[] = [
  { label: "Dashboard", href: "/", visible: true, icon: Dashboard },
  { label: "Customers", href: "/customers", visible: true, icon: UserMultiple },
  { label: "Outside Vanta", href: "/outside-vanta", visible: true, icon: Restaurant },
  { label: "Finance", href: "/finance", visible: true, icon: Currency },
  { label: "Settings", href: "/settings", visible: true, icon: Settings },
  { label: "Calendar", href: "/calendar", visible: false },
  { label: "Reports", href: "/reports", visible: false },
  { label: "Notifications", href: "/notifications", visible: false },
  { label: "User Management", href: "/settings/users", visible: false },
];

interface AppSidebarProps {
  expanded: boolean;
  isCompact: boolean;
  onNavigate: () => void;
  onOverlayClick: MouseEventHandler<HTMLDivElement>;
  navRef: RefObject<HTMLElement | null>;
}

export function AppSidebar({ expanded, isCompact, onNavigate, onOverlayClick, navRef }: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <SideNav
      aria-label="Primary navigation"
      ref={navRef}
      expanded={expanded}
      isPersistent={!isCompact}
      isRail={!isCompact && !expanded}
      addMouseListeners={false}
      addFocusListeners={false}
      onOverlayClick={onOverlayClick}
      className="app-sidebar"
    >
      <SideNavItems isSideNavExpanded={expanded}>
        {navigationItems.filter((item) => item.visible).map((item) => (
          <SideNavLink
            key={item.href}
            as={Link}
            href={item.href}
            isActive={item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)}
            isSideNavExpanded={expanded}
            renderIcon={item.icon}
            aria-label={item.label}
            title={!isCompact && !expanded ? item.label : undefined}
            onClick={onNavigate}
          >
            {item.label}
          </SideNavLink>
        ))}
      </SideNavItems>
    </SideNav>
  );
}
