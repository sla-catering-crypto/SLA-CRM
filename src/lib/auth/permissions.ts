export type AppRole = "super_admin" | "admin" | "accountant" | "staff";

export const permissionDefinitions = [
  ["dashboard.view", "dashboard", "View the role-appropriate dashboard", false],
  ["dashboard.financial_summary", "dashboard", "View approved financial summaries", false],
  ["customers.view", "customers", "View customer records", false],
  ["customers.create", "customers", "Create customers", false],
  ["customers.update", "customers", "Edit customers", false],
  ["customers.archive", "customers", "Archive customers", false],
  ["records.archive", "records", "Archive business records", true],
  ["records.remove", "records", "Move records to the Recycle Bin", true],
  ["records.restore", "records", "Restore records from the Recycle Bin", true],
  ["records.permanent_delete", "records", "Permanently delete eligible records", true],
  ["records.bulk_archive", "records", "Archive selected business records", true],
  ["records.bulk_remove", "records", "Move selected records to the Recycle Bin", true],
  ["attachments.remove", "attachments", "Remove or archive uploaded attachments", true],
  ["attachments.replace", "attachments", "Replace uploaded attachments", true],
  ["financial.reverse", "finance", "Create linked reversals for posted finance records", true],
  ["bookings.view", "bookings", "View bookings", false],
  ["bookings.view_assigned", "bookings", "View explicitly assigned events", false],
  ["bookings.create", "bookings", "Create booking drafts", false],
  ["bookings.update", "bookings", "Edit booking drafts", false],
  ["bookings.confirm", "bookings", "Confirm bookings", false],
  ["bookings.cancel", "bookings", "Cancel bookings", false],
  ["bookings.complete", "bookings", "Complete meal sessions", false],
  ["vanta.view", "vanta", "View Outside Vanta events", false],
  ["vanta.create", "vanta", "Create Outside Vanta events", false],
  ["vanta.update", "vanta", "Edit Outside Vanta events", false],
  ["calendar.view", "calendar", "View the business calendar", false],
  ["calendar.view_assigned", "calendar", "View assigned event dates", false],
  ["staff.view", "staff", "View approved staff records", false],
  ["staff.view_assigned", "staff", "View own event assignments", false],
  ["staff.assign", "staff", "Assign registered staff to events", false],
  ["staff.update", "staff", "Edit approved staff assignments", false],
  ["wages.view", "wages", "View authorized wage records", false],
  ["wages.view_own", "wages", "View own linked wage information", false],
  ["wages.pay", "wages", "Record authorized wage settlements", false],
  ["payments.view", "payments", "View authorized customer payments", false],
  ["payments.record", "payments", "Record authorized customer collections", false],
  ["payments.refund", "payments", "Issue authorized refunds", false],
  ["payments.reverse", "payments", "Reverse an authorized payment", true],
  ["expenses.view", "expenses", "View authorized expenses", false],
  ["expenses.create", "expenses", "Submit expenses", false],
  ["expenses.update", "expenses", "Edit eligible expenses", false],
  ["expenses.approve", "expenses", "Approve expenses", false],
  ["suppliers.view", "suppliers", "View suppliers", false],
  ["suppliers.manage", "suppliers", "Manage suppliers", false],
  ["finance.view", "finance", "View approved finance records", false],
  ["finance.accounts", "finance", "View payment accounts", false],
  ["finance.reconcile", "finance", "Reconcile accounts", false],
  ["finance.owner_transactions", "finance", "Create owner contributions or withdrawals", true],
  ["budgets.view", "budgets", "View monthly budgets", false],
  ["budgets.manage", "budgets", "Manage monthly budgets", true],
  ["reports.view", "reports", "View authorized reports", false],
  ["reports.financial", "reports", "View financial reports", false],
  ["reports.export", "reports", "Export authorized reports", false],
  ["documents.view", "documents", "View authorized documents", false],
  ["documents.view_assigned", "documents", "View assigned event documents", false],
  ["documents.generate", "documents", "Generate approved documents", false],
  ["documents.share", "documents", "Share approved documents", false],
  ["users.manage", "users", "Manage invited application profiles", true],
  ["roles.manage", "roles", "Manage role templates and overrides", true],
  ["audit.view", "audit", "View protected activity history", true],
  ["settings.business", "settings", "Change business identity settings", true],
  ["settings.policies", "settings", "Change business and financial policies", true],
  ["settings.security", "settings", "Change account security settings", true],
  ["backups.manage", "backups", "Manage backup and recovery settings", true],
  ["profile.update_own", "profile", "Edit own non-security profile details", false],
  ["notifications.view_own", "notifications", "View own notifications", false],
] as const;

export type PermissionCode = (typeof permissionDefinitions)[number][0];

export const rolePermissionDefaults: Record<AppRole, readonly PermissionCode[]> = {
  super_admin: ["dashboard.view", "dashboard.financial_summary", "customers.view", "customers.create", "customers.update", "customers.archive", "records.archive", "records.remove", "records.restore", "records.permanent_delete", "records.bulk_archive", "records.bulk_remove", "attachments.remove", "attachments.replace", "financial.reverse", "bookings.view", "bookings.view_assigned", "bookings.create", "bookings.update", "bookings.confirm", "bookings.cancel", "bookings.complete", "vanta.view", "vanta.create", "vanta.update", "calendar.view", "calendar.view_assigned", "staff.view", "staff.view_assigned", "staff.assign", "staff.update", "wages.view", "wages.view_own", "wages.pay", "payments.view", "payments.record", "payments.refund", "payments.reverse", "expenses.view", "expenses.create", "expenses.update", "expenses.approve", "suppliers.view", "suppliers.manage", "finance.view", "finance.accounts", "finance.reconcile", "finance.owner_transactions", "budgets.view", "budgets.manage", "reports.view", "reports.financial", "reports.export", "documents.view", "documents.view_assigned", "documents.generate", "documents.share", "users.manage", "roles.manage", "audit.view", "settings.business", "settings.policies", "settings.security", "backups.manage", "profile.update_own", "notifications.view_own"],
  admin: ["dashboard.view", "customers.view", "customers.create", "customers.update", "bookings.view", "bookings.create", "bookings.update", "bookings.confirm", "bookings.cancel", "bookings.complete", "vanta.view", "vanta.create", "vanta.update", "calendar.view", "staff.view_assigned", "staff.assign", "staff.update", "payments.view", "payments.record", "expenses.create", "documents.view", "documents.generate", "documents.share", "profile.update_own", "notifications.view_own"],
  accountant: ["dashboard.view", "dashboard.financial_summary", "customers.view", "bookings.view", "vanta.view", "calendar.view", "staff.view", "wages.view", "wages.pay", "payments.view", "payments.record", "payments.refund", "expenses.view", "expenses.create", "expenses.update", "expenses.approve", "suppliers.view", "suppliers.manage", "finance.view", "finance.accounts", "finance.reconcile", "budgets.view", "reports.view", "reports.financial", "reports.export", "documents.view", "documents.generate", "profile.update_own", "notifications.view_own"],
  staff: ["dashboard.view", "bookings.view_assigned", "calendar.view_assigned", "staff.view_assigned", "documents.view_assigned", "profile.update_own", "notifications.view_own"],
};

const ownerOnlyPermissions = new Set<PermissionCode>(permissionDefinitions.filter(([, , , ownerOnly]) => ownerOnly).map(([code]) => code));

export function evaluatePermission(input: {
  role: AppRole | null;
  active: boolean;
  permission: PermissionCode;
  overrides?: ReadonlyMap<PermissionCode, boolean>;
}): boolean {
  if (!input.active || !input.role) return false;
  if (input.role === "super_admin") return true;
  if (ownerOnlyPermissions.has(input.permission)) return false;
  const override = input.overrides?.get(input.permission);
  if (override !== undefined) return override;
  return rolePermissionDefaults[input.role].includes(input.permission);
}
