import { describe, expect, it } from "vitest";
import { lifecycleFailureMessage } from "@/features/records/lifecycle-failure-message";

describe("record lifecycle failure messages", () => {
  it("shows the safe protected-dependency reason returned by the database", () => {
    const reason = "Bookings or issued documents depend on this customer. Archive the profile to preserve history.";
    expect(lifecycleFailureMessage("permanent_delete", { code: "55000", message: reason })).toBe(reason);
  });

  it("distinguishes a missing AAL2 database session", () => {
    expect(lifecycleFailureMessage("permanent_delete", {
      code: "42501",
      message: "active Super Admin MFA is required",
    })).toContain("database did not receive an AAL2 session");
  });

  it("explains that the database recent-MFA guard rejected the request", () => {
    expect(lifecycleFailureMessage("permanent_delete", {
      code: "42501",
      message: "type DELETE and complete recent Super Admin MFA before permanent deletion",
    })).toContain("five-minute MFA check");
  });

  it("asks for a fresh preview after a concurrent state change", () => {
    expect(lifecycleFailureMessage("permanent_delete", { code: "40001", message: "stale record" })).toContain("record state changed");
  });
});
