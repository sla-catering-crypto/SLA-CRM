import { describe, expect, it } from "vitest";
import { formatDate, formatINR, formatIndianNumber, formatTime } from "@/lib/format/india";

describe("India display formatting", () => {
  it("formats INR and Indian digit grouping", () => {
    expect(formatINR("1234567.5")).toContain("12,34,567.50");
    expect(formatINR("123456789012.34")).toContain("1,23,45,67,89,012.34");
    expect(formatINR("-1250.05")).toContain("-₹1,250.05");
    expect(formatIndianNumber(1234567)).toBe("12,34,567");
  });

  it("formats business dates and times in Asia/Kolkata", () => {
    expect(formatDate("2026-12-26")).toBe("26-12-2026");
    expect(formatDate("2026-12-25T18:30:00Z")).toBe("26-12-2026");
    expect(formatTime("2026-12-25T18:30:00Z")).toContain("12:00");
    expect(formatDate("not-a-date")).toBe("Date unavailable");
  });
});
