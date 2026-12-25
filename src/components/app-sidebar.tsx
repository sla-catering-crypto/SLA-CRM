"use client";

import Link from "next/link";
import { SideNav, SideNavItems, SideNavLink } from "@carbon/react";
import { usePathname } from "next/navigation";
import type { RefObject } from "react";

interface NavigationItem {
  label: string;
  href: string;
  visible: boolean;
}

const navigationItems: NavigationItem[] = [
  { label: "Dashboard", href: "/", visible: true },
  { label: "Customers", href: "/customers", visible: true },
  { label: "Outside Vanta", href: "/outside-vanta", visible: true },
  { label: "Finance", href: "/finance", visible: true },
  { label: "Settings", href: "/settings", visible: true },
  { label: "Calendar", href: "/calendar", visible: false },
  { label: "Reports", href: "/reports", visible: false },
  { label: "Notifications", href: "/notifications", visible: false },
  { label: "User Management", href: "/settings/users", visible: false },
];

interface AppSidebarProps {
  expanded: boolean;
  isMobile: boolean;
  onNavigate: () => void;
  navRef: RefObject<HTMLElement | null>;
}

export function AppSidebar({ expanded, isMobile, onNavigate, navRef }: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <SideNav
      aria-label="Primary navigation"
      ref={navRef}
      expanded={expanded}
      isPersistent={!isMobile}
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
            onClick={onNavigate}
          >
            {item.label}
          </SideNavLink>
        ))}
      </SideNavItems>
    </SideNav>
  );
}
