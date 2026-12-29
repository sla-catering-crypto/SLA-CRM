import type { PermissionCode, AppRole } from "@/lib/auth/permissions";

export type NavigationDestination = Readonly<{
  id: string;
  label: string;
  href: string;
  permission: PermissionCode;
  ownerRoute?: boolean;
  keywords?: readonly string[];
}>;

export type NavigationGroup = Readonly<{
  id: string;
  label: string;
  permission: PermissionCode;
  icon: "dashboard" | "customers" | "bookings" | "staff" | "finance" | "reports" | "documents" | "settings";
  destinations: readonly NavigationDestination[];
}>;

const owner = true;
const destination = (id: string, label: string, href: string, permission: PermissionCode, keywords: readonly string[] = [], ownerRoute = owner): NavigationDestination => ({ id, label, href, permission, ownerRoute, keywords });

/** The single source for primary navigation, route search, mobile More and quick create. */
export const primaryNavigation: readonly NavigationGroup[] = [
  {
    id: "dashboard", label: "Dashboard", permission: "dashboard.view", icon: "dashboard",
    destinations: [destination("dashboard", "Dashboard", "/", "dashboard.view", ["home", "overview"], false)],
  },
  {
    id: "customers", label: "Customers", permission: "customers.view", icon: "customers",
    destinations: [
      destination("customers-all", "All customers", "/customers", "customers.view", ["directory"]),
      destination("customer-create", "New customer", "/customers/new", "customers.create", ["add"]),
    ],
  },
  {
    id: "bookings", label: "Bookings", permission: "bookings.view", icon: "bookings",
    destinations: [
      destination("bookings-all", "All bookings", "/bookings", "bookings.view"),
      destination("booking-create", "New booking", "/bookings/new", "bookings.create", ["add", "regular catering"]),
      destination("outside-vanta", "Outside Vanta", "/outside-vanta", "vanta.view", ["events"]),
      destination("calendar", "Calendar", "/calendar", "calendar.view", ["schedule"]),
    ],
  },
  {
    id: "staff", label: "Staff", permission: "wages.view", icon: "staff",
    destinations: [destination("staff-assignments-wages", "Assignments and wages", "/outside-vanta/staff-payments", "wages.view", ["salary", "payments", "outstanding", "workers"])],
  },
  {
    id: "finance", label: "Finance", permission: "finance.view", icon: "finance",
    destinations: [
      destination("finance-overview", "Overview", "/finance", "finance.view"),
      destination("finance-expenses", "Expenses and purchases", "/finance/expenses", "expenses.view", ["bills"]),
      destination("finance-transactions", "Transactions", "/finance/transactions", "finance.view"),
      destination("finance-accounts", "Accounts", "/finance/accounts", "finance.accounts", ["cash", "bank", "upi", "transfers", "reconciliation"]),
      destination("finance-outstanding", "Outstanding", "/finance/outstanding", "finance.view", ["customer", "supplier", "staff", "dues"]),
      destination("finance-budgets", "Budgets", "/budgets", "budgets.view", ["monthly"]),
    ],
  },
  {
    id: "reports", label: "Reports", permission: "reports.view", icon: "reports",
    destinations: [
      destination("reports-overview", "Overview", "/reports", "reports.view"),
      destination("report-events", "Event profitability", "/reports/events", "reports.financial", ["bookings"]),
      destination("report-monthly", "Monthly reports", "/reports/monthly", "reports.financial"),
      destination("report-outstanding", "Outstanding balances", "/reports/outstanding", "reports.financial"),
      destination("report-cash-flow", "Cash flow", "/reports/cash-flow", "reports.financial"),
      destination("report-customers", "Customer analysis", "/reports/customers", "reports.financial"),
      destination("report-expenses", "Expense analysis", "/reports/expenses", "reports.financial"),
      destination("report-staff", "Staff report", "/reports/staff", "reports.financial"),
    ],
  },
  {
    id: "documents", label: "Documents", permission: "documents.view", icon: "documents",
    destinations: [
      destination("documents-all", "All documents", "/documents", "documents.view"),
      destination("document-quotations", "Quotations", "/documents/quotations", "documents.view"),
      destination("document-confirmations", "Booking confirmations", "/documents/confirmations", "documents.view"),
      destination("document-receipts", "Receipts", "/documents/receipts", "documents.view"),
    ],
  },
  {
    id: "settings", label: "Settings", permission: "settings.business", icon: "settings",
    destinations: [destination("settings-home", "Settings", "/settings", "settings.business")],
  },
];

export const financePrimaryDestinations = primaryNavigation.find((group) => group.id === "finance")!.destinations;
export const financeSecondaryDestinations: readonly NavigationDestination[] = [
  destination("finance-customer-payments", "Customer payments", "/finance/payments", "payments.view"),
  destination("finance-bills", "Bills", "/finance/bills", "expenses.view"),
  destination("finance-suppliers", "Suppliers", "/finance/suppliers", "suppliers.view"),
  destination("finance-allocations", "Booking allocations", "/finance/allocations", "expenses.view"),
  destination("finance-owner-transactions", "Owner transactions", "/finance/owner-transactions", "finance.owner_transactions"),
  destination("finance-monthly-summary", "Monthly summary", "/finance/monthly-summary", "finance.view"),
  destination("finance-periods", "Monthly closing and periods", "/finance/periods", "finance.view"),
  destination("finance-payment-accounts", "Payment accounts", "/settings/payment-accounts", "finance.accounts"),
];

export type WorkspaceModule = Readonly<{
  id: "bookings" | "staff" | "finance";
  label: string;
  destinations: readonly NavigationDestination[];
  secondaryDestinations?: readonly NavigationDestination[];
}>;

export const bookingsModuleDestinations: readonly NavigationDestination[] = [
  destination("module-bookings-all", "All Bookings", "/bookings", "bookings.view", [], false),
  destination("module-bookings-vanta", "Outside Vanta", "/outside-vanta", "vanta.view", [], false),
  destination("module-bookings-calendar", "Calendar", "/calendar", "calendar.view", [], false),
];

export const staffModuleDestinations: readonly NavigationDestination[] = [
  destination("module-staff-overview", "Overview", "/outside-vanta", "vanta.view", [], false),
  destination("module-staff-assignments", "Assignments", "/outside-vanta/staff-payments", "wages.view", [], false),
  destination("module-staff-payments", "Salary Payments", "/outside-vanta/staff-payments?view=payments", "wages.view", [], false),
  destination("module-staff-outstanding", "Outstanding Wages", "/finance/outstanding?tab=staff", "wages.view", [], false),
];

export const financeModule: WorkspaceModule = {
  id: "finance",
  label: "Finance",
  destinations: financePrimaryDestinations.map((item) => item.id === "finance-expenses" ? { ...item, label: "Expenses" } : item),
  secondaryDestinations: financeSecondaryDestinations,
};

function routePath(href: string): string {
  return href.split(/[?#]/, 1)[0];
}

export function workspaceModuleForPath(pathname: string, search = ""): WorkspaceModule | undefined {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (pathname === "/outside-vanta/staff-payments" || pathname === "/finance/staff-payments" || (pathname === "/finance/outstanding" && query.get("tab") === "staff")) {
    return { id: "staff", label: "Staff", destinations: staffModuleDestinations };
  }
  if (pathname.startsWith("/finance") || pathname.startsWith("/budgets")) return financeModule;
  if (pathname === "/bookings" || pathname.startsWith("/bookings/") || pathname === "/outside-vanta" || pathname.startsWith("/outside-vanta/") || pathname === "/calendar") {
    return { id: "bookings", label: "Bookings", destinations: bookingsModuleDestinations };
  }
  return undefined;
}

export function moduleDestinationMatches(pathname: string, search: string, href: string): boolean {
  const destinationPath = routePath(href);
  if (destinationPath === "/" ? pathname !== "/" : pathname !== destinationPath && !pathname.startsWith(`${destinationPath}/`)) return false;
  if (destinationPath === "/outside-vanta" && pathname === "/outside-vanta/staff-payments") return false;
  const current = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const expected = new URLSearchParams(href.includes("?") ? href.slice(href.indexOf("?") + 1).split("#", 1)[0] : "");
  for (const [key, value] of expected) if (current.get(key) !== value) return false;
  if (destinationPath === "/outside-vanta/staff-payments" && !expected.has("view") && current.get("view") === "payments") return false;
  if (destinationPath === "/finance/outstanding" && !expected.has("tab") && current.get("tab") === "staff") return false;
  return true;
}

export const quickCreateDestinations: readonly NavigationDestination[] = [
  destination("create-customer", "New customer", "/customers/new", "customers.create"),
  destination("create-booking", "New booking", "/bookings/new", "bookings.create"),
  destination("create-outside-vanta", "Outside Vanta event", "/outside-vanta/new", "vanta.create"),
  destination("create-expense", "Add expense", "/finance/expenses/new", "expenses.create"),
  destination("create-customer-payment", "Record customer payment", "/finance/payments", "payments.record"),
  destination("create-staff-payment", "Record staff payment", "/outside-vanta/staff-payments", "wages.pay"),
  destination("create-staff-assignment", "New staff assignment", "/outside-vanta/new#section-staff-and-wages", "staff.assign"),
  destination("create-quotation", "New quotation draft", "/bookings/new?intent=quotation", "documents.generate"),
];

export const settingsGroups = ["General", "Business", "Team", "Security", "Notifications", "System"] as const;
export const settingsDestinations: readonly (NavigationDestination & { group: (typeof settingsGroups)[number]; description: string })[] = [
  { ...destination("settings-profile-home", "My profile", "/settings/profile", "profile.update_own", [], false), group: "General", description: "Account identity and role" },
  { ...destination("settings-business-profile", "Business profile", "/settings#business-profile", "settings.business"), group: "General", description: "Business name and regional defaults" },
  { ...destination("settings-appearance", "Appearance", "/settings#appearance", "profile.update_own"), group: "General", description: "Carbon Gray 10 or Gray 100 theme" },
  { ...destination("settings-policies", "Business policies", "/settings/business-policies", "settings.policies"), group: "Business", description: "Pricing, payment and cancellation rules" },
  { ...destination("settings-payments", "Payment accounts", "/settings/payment-accounts", "finance.accounts"), group: "Business", description: "Cash, bank and UPI accounts" },
  { ...destination("settings-user-management", "User management", "/settings/users", "users.manage"), group: "Team", description: "Active staff and application users" },
  { ...destination("settings-user-invitations", "Invitations", "/settings/users/invitations", "users.manage"), group: "Team", description: "Pending and completed invitations" },
  { ...destination("settings-role-management", "Roles and permissions", "/settings/roles", "roles.manage"), group: "Team", description: "Role defaults and individual access" },
  { ...destination("settings-password-mfa", "Sessions and MFA", "/settings/sessions", "profile.update_own", [], false), group: "Security", description: "Current session and sign-out controls" },
  { ...destination("settings-audit", "Activity logs", "/settings/activity-logs", "audit.view"), group: "Security", description: "Protected account and change history" },
  { ...destination("settings-alerts", "Notification preferences", "/settings/notifications", "notifications.view_own"), group: "Notifications", description: "Reminder and alert settings" },
  { ...destination("settings-notification-center", "Notification centre", "/notifications", "notifications.view_own"), group: "Notifications", description: "Recent event and budget alerts" },
  { ...destination("settings-connected-devices", "Connected devices", "/settings/devices", "notifications.view_own"), group: "Notifications", description: "Push notification subscriptions" },
  { ...destination("settings-install-app", "Install application", "/settings/install", "profile.update_own"), group: "System", description: "PWA installation and updates" },
  { ...destination("settings-recovery", "Recycle bin", "/settings/recycle-bin", "customers.archive"), group: "System", description: "Restore eligible archived records" },
  { ...destination("settings-system-info", "System information", "/settings/system", "backups.manage"), group: "System", description: "Readiness and hosted service checks" },
];

export function canSeeDestination(item: NavigationDestination, permissions: readonly string[], role: AppRole): boolean {
  return (!item.ownerRoute || role === "super_admin") && permissions.includes(item.permission);
}

export function pathMatches(pathname: string, href: string): boolean {
  const path = href.split(/[?#]/, 1)[0];
  return path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);
}

export function destinationForPath(pathname: string, permissions: readonly string[], role: AppRole): NavigationDestination | undefined {
  return [...primaryNavigation.flatMap((group) => group.destinations), ...financeSecondaryDestinations, ...settingsDestinations]
    .filter((item) => canSeeDestination(item, permissions, role) && pathMatches(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
