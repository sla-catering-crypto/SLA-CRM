import { describe, expect, it } from "vitest";
import { canSeeDestination, destinationForPath, moduleDestinationMatches, primaryNavigation, settingsDestinations, workspaceModuleForPath } from "@/lib/navigation/registry";

describe("Phase 12 navigation registry", () => {
  it("keeps exactly the eight approved primary modules", () => {
    expect(primaryNavigation.map((item) => item.label)).toEqual([
      "Dashboard", "Customers", "Bookings", "Staff", "Finance", "Reports", "Documents", "Settings",
    ]);
  });

  it("does not repeat a primary destination within or across modules", () => {
    const hrefs = primaryNavigation.flatMap((group) => group.destinations.map((item) => item.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("activates the most specific destination for a deep link", () => {
    const permissions = primaryNavigation.flatMap((group) => group.destinations.map((item) => item.permission));
    expect(destinationForPath("/reports/cash-flow", permissions, "super_admin")?.label).toBe("Cash flow");
    expect(destinationForPath("/bookings/abc/edit", permissions, "super_admin")?.label).toBe("All bookings");
  });

  it("hides owner-only routes from other roles while keeping personal settings", () => {
    expect(canSeeDestination(primaryNavigation[1].destinations[0], ["customers.view"], "admin")).toBe(false);
    const ownProfile = settingsDestinations.find((item) => item.href === "/settings/profile");
    expect(ownProfile).toBeDefined();
    expect(canSeeDestination(ownProfile!, ["profile.update_own"], "staff")).toBe(true);
  });

  it("selects the matching shared module from the route", () => {
    const staffModule = workspaceModuleForPath("/outside-vanta/staff-payments");
    expect(staffModule?.id).toBe("staff");
    expect(staffModule?.destinations.map((item) => item.label)).toEqual(["Overview", "Assignments", "Salary Payments", "Outstanding Wages"]);
    expect(workspaceModuleForPath("/finance/outstanding", "tab=staff")?.id).toBe("staff");
    const financeModule = workspaceModuleForPath("/finance/expenses");
    expect(financeModule?.id).toBe("finance");
    expect(financeModule?.destinations.map((item) => item.label)).toEqual(["Overview", "Expenses", "Transactions", "Accounts", "Outstanding", "Budgets"]);
    expect(workspaceModuleForPath("/budgets")?.id).toBe("finance");
    const bookingsModule = workspaceModuleForPath("/bookings/123");
    expect(bookingsModule?.id).toBe("bookings");
    expect(bookingsModule?.destinations.map((item) => item.label)).toEqual(["All Bookings", "Outside Vanta", "Calendar"]);
    expect(workspaceModuleForPath("/outside-vanta/123")?.id).toBe("bookings");
    expect(workspaceModuleForPath("/settings/system")).toBeUndefined();
  });

  it("keeps staff navigation tabs distinct on shared page paths", () => {
    expect(moduleDestinationMatches("/outside-vanta/staff-payments", "", "/outside-vanta/staff-payments")).toBe(true);
    expect(moduleDestinationMatches("/outside-vanta/staff-payments", "view=payments", "/outside-vanta/staff-payments")).toBe(false);
    expect(moduleDestinationMatches("/outside-vanta/staff-payments", "view=payments", "/outside-vanta/staff-payments?view=payments")).toBe(true);
    expect(moduleDestinationMatches("/outside-vanta/staff-payments", "", "/outside-vanta")).toBe(false);
    expect(moduleDestinationMatches("/finance/outstanding", "tab=staff", "/finance/outstanding?tab=staff")).toBe(true);
  });
});
