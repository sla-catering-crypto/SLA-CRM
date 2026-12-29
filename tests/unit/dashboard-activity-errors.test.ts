import { describe, expect, it } from "vitest";
import { dashboardActivityErrors } from "@/features/dashboard/activity-errors";

describe("dashboard activity error attribution", () => {
  it("identifies the failed request without marking successful sections unavailable", () => {
    expect(dashboardActivityErrors([
      { label: "Today's sessions", request: "booking_sessions.today", error: null },
      { label: "Recent bookings", request: "bookings.recent", error: { code: "PGRST200" } },
    ])).toEqual([{ label: "Recent bookings", request: "bookings.recent", code: "PGRST200" }]);
  });
  it("redacts malformed diagnostic codes", () => {
    expect(dashboardActivityErrors([{ label: "Completion reviews", request: "booking_sessions.overdue_count", error: { code: "private record details" } }])[0].code).toBe("UNKNOWN");
  });
});
