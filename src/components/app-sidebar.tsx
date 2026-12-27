"use client";

import Link from "next/link";
import { SideNav, SideNavItems, SideNavLink, SideNavMenu, SideNavMenuItem } from "@carbon/react";
import { Calendar, Currency, Dashboard, Restaurant, Settings, UserMultiple } from "@carbon/icons-react";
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
  { label: "Bookings", href: "/bookings", visible: true, icon: Calendar },
  { label: "Outside Vanta", href: "/outside-vanta", visible: true, icon: Restaurant },
  { label: "Finance", href: "/finance", visible: true, icon: Currency },
  { label: "Settings", href: "/settings", visible: true, icon: Settings },
  { label: "Business Policies", href: "/settings/business-policies", visible: true, icon: Settings },
  { label: "Payment Accounts", href: "/settings/payment-accounts", visible: true, icon: Currency },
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
        {navigationItems.filter((item) => item.visible).map((item) => item.href === "/outside-vanta" ? (
          <SideNavMenu key={item.href} title="Outside Vanta" renderIcon={Restaurant} isActive={pathname.startsWith("/outside-vanta")} defaultExpanded={pathname.startsWith("/outside-vanta")} isSideNavExpanded={expanded}>
            <SideNavMenuItem as={Link} href="/outside-vanta" isActive={pathname === "/outside-vanta"} onClick={onNavigate}>All Events</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/outside-vanta/new" isActive={pathname === "/outside-vanta/new"} onClick={onNavigate}>New Event</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/outside-vanta/staff-payments" isActive={pathname === "/outside-vanta/staff-payments"} onClick={onNavigate}>Staff Payments</SideNavMenuItem>
          </SideNavMenu>
        ) : item.href === "/finance" ? <div key="finance-navigation">
          <SideNavLink as={Link} href="/finance" isActive={pathname === "/finance"} isSideNavExpanded={expanded} renderIcon={Currency}
            aria-label="Finance" title={!isCompact && !expanded ? "Finance" : undefined} onClick={onNavigate}>Finance</SideNavLink>
          <SideNavMenu title="Purchases" renderIcon={Restaurant} isActive={pathname.startsWith("/finance/expenses") || pathname.startsWith("/finance/suppliers") || pathname.startsWith("/finance/bills")}
            defaultExpanded={pathname.startsWith("/finance/expenses") || pathname.startsWith("/finance/suppliers") || pathname.startsWith("/finance/bills")} isSideNavExpanded={expanded}>
            <SideNavMenuItem as={Link} href="/finance/expenses" isActive={pathname.startsWith("/finance/expenses")} onClick={onNavigate}>Expenses</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/suppliers" isActive={pathname.startsWith("/finance/suppliers")} onClick={onNavigate}>Suppliers</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/bills" isActive={pathname.startsWith("/finance/bills")} onClick={onNavigate}>Bills</SideNavMenuItem>
          </SideNavMenu>
          <SideNavMenu title="Cash and reports" renderIcon={Dashboard} isActive={pathname.startsWith("/finance/payments") || pathname.startsWith("/finance/staff-payments") || pathname.startsWith("/finance/outstanding") || pathname.startsWith("/finance/owner-transactions") || pathname.startsWith("/finance/accounts") || pathname.startsWith("/finance/transactions") || pathname.startsWith("/finance/monthly-summary")}
            defaultExpanded={pathname.startsWith("/finance/payments") || pathname.startsWith("/finance/staff-payments") || pathname.startsWith("/finance/outstanding") || pathname.startsWith("/finance/owner-transactions") || pathname.startsWith("/finance/accounts") || pathname.startsWith("/finance/transactions") || pathname.startsWith("/finance/monthly-summary")} isSideNavExpanded={expanded}>
            <SideNavMenuItem as={Link} href="/finance/payments" isActive={pathname === "/finance/payments"} onClick={onNavigate}>Customer payments</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/staff-payments" isActive={pathname.startsWith("/finance/staff-payments")} onClick={onNavigate}>Staff payments</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/outstanding" isActive={pathname.startsWith("/finance/outstanding")} onClick={onNavigate}>Outstanding</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/owner-transactions" isActive={pathname.startsWith("/finance/owner-transactions")} onClick={onNavigate}>Owner transactions</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/accounts" isActive={pathname.startsWith("/finance/accounts")} onClick={onNavigate}>Accounts</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/transactions" isActive={pathname.startsWith("/finance/transactions")} onClick={onNavigate}>Transactions</SideNavMenuItem>
            <SideNavMenuItem as={Link} href="/finance/monthly-summary" isActive={pathname.startsWith("/finance/monthly-summary")} onClick={onNavigate}>Monthly summary</SideNavMenuItem>
          </SideNavMenu>
        </div> : (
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
