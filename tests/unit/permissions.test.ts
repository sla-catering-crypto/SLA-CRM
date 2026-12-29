import { describe, expect, it } from "vitest";
import { evaluatePermission, permissionDefinitions, rolePermissionDefaults } from "@/lib/auth/permissions";

describe("effective role permissions", () => {
  it("defaults to deny for inactive profiles and unknown roles", () => {
    expect(evaluatePermission({ role: "admin", active: false, permission: "bookings.view" })).toBe(false);
    expect(evaluatePermission({ role: null, active: true, permission: "bookings.view" })).toBe(false);
  });

  it("applies explicit denial before role defaults and explicit grants to eligible permissions", () => {
    expect(evaluatePermission({ role: "admin", active: true, permission: "bookings.view", overrides: new Map([["bookings.view", false]]) })).toBe(false);
    expect(evaluatePermission({ role: "staff", active: true, permission: "bookings.view_assigned", overrides: new Map([["bookings.view_assigned", false]]) })).toBe(false);
    expect(evaluatePermission({ role: "staff", active: true, permission: "customers.view", overrides: new Map([["customers.view", true]]) })).toBe(true);
  });

  it("never grants owner-only permissions to a non-owner override", () => {
    expect(evaluatePermission({ role: "accountant", active: true, permission: "finance.owner_transactions", overrides: new Map([["finance.owner_transactions", true]]) })).toBe(false);
    expect(evaluatePermission({ role: "admin", active: true, permission: "users.manage", overrides: new Map([["users.manage", true]]) })).toBe(false);
    expect(evaluatePermission({ role: "super_admin", active: true, permission: "users.manage" })).toBe(true);
  });

  it("keeps every Phase 12.4 destructive and financial correction permission Super Admin only", () => {
    const protectedCodes = ["records.archive", "records.remove", "records.restore", "records.permanent_delete", "records.bulk_archive", "records.bulk_remove", "attachments.remove", "attachments.replace", "financial.reverse"] as const;
    const definitions = new Map(permissionDefinitions.map(([code, , , ownerOnly]) => [code, ownerOnly]));
    for (const permission of protectedCodes) {
      expect(definitions.get(permission)).toBe(true);
      for (const role of ["admin", "accountant", "staff"] as const) {
        expect(evaluatePermission({ role, active: true, permission, overrides: new Map([[permission, true]]) })).toBe(false);
      }
      expect(evaluatePermission({ role: "super_admin", active: true, permission })).toBe(true);
    }
  });

  it("keeps the role registry unique and covers every role template", () => {
    const codes = permissionDefinitions.map(([code]) => code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const role of ["super_admin", "admin", "accountant", "staff"] as const) {
      for (const permission of rolePermissionDefaults[role]) expect(codes).toContain(permission);
    }
  });
});
