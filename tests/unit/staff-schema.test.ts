import { describe, expect, it } from "vitest";
import { staffAssignmentsSchema } from "@/features/staff/staff-schema";

const sessionA = "550e8400-e29b-41d4-a716-446655440000";
const sessionB = "550e8400-e29b-41d4-a716-446655440001";

function assignment(overrides: Record<string, unknown> = {}) {
  return {
    workerName: "Ramesh",
    mobileNumber: "9876543210",
    workerRole: "Cook",
    workDate: "2026-12-26",
    agreedSalary: "2000.00",
    notes: "",
    sessionClientIds: [sessionA],
    ...overrides,
  };
}

describe("worker-day assignment validation", () => {
  it("accepts a valid daily worker without creating a permanent profile", () => {
    expect(staffAssignmentsSchema.safeParse([assignment()]).success).toBe(true);
  });

  it("rejects zero and invalid mobile numbers", () => {
    const parsed = staffAssignmentsSchema.safeParse([assignment({ agreedSalary: "0.00", mobileNumber: "123" })]);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues.map((issue) => issue.path.at(-1))).toEqual(["agreedSalary", "mobileNumber"]);
  });

  it("rejects duplicate session links within a worker-day", () => {
    const parsed = staffAssignmentsSchema.safeParse([assignment({ sessionClientIds: [sessionA, sessionA] })]);
    expect(parsed.success).toBe(false);
  });

  it("allows a worker to link multiple sessions on the same workday", () => {
    expect(staffAssignmentsSchema.safeParse([assignment({ sessionClientIds: [sessionA, sessionB] })]).success).toBe(true);
  });

  it("rejects duplicate worker identities for one workday", () => {
    const parsed = staffAssignmentsSchema.safeParse([
      assignment({ mobileNumber: "" }),
      assignment({ workerName: "RAMESH", mobileNumber: "", sessionClientIds: [sessionB] }),
    ]);
    expect(parsed.success).toBe(false);
  });

  it("normalizes a +91-prefixed phone before duplicate detection", () => {
    const parsed = staffAssignmentsSchema.safeParse([
      assignment(),
      assignment({ workerName: "Alternate spelling", mobileNumber: "+91 98765 43210", sessionClientIds: [sessionB] }),
    ]);
    expect(parsed.success).toBe(false);
  });
});
