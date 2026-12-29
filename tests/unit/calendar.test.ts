import { describe, expect, it } from "vitest";
import { calendarEventsForDate, calendarMonthCells, calendarRange, findCalendarConflicts, formatBusinessDate, formatBusinessTime, indiaDateKey, shiftBusinessDate, type CalendarEvent } from "@/features/calendar/model";

const event = (id: string, bookingId: string, startsAt: string, endsAt: string, staff: CalendarEvent["staff"] = []): CalendarEvent => ({
  id, bookingId, bookingCode: `SLA-B-${bookingId}`, customerId: `customer-${bookingId}`, customerName: "Synthetic Customer",
  customerMobile: "9876543210", functionType: "Wedding", bookingType: "regular", bookingStatus: "confirmed", sessionStatus: "scheduled",
  sessionCode: id, sessionName: "Breakfast", mealType: "breakfast", startsAt, endsAt, venue: "Synthetic Hall", locationUrl: "",
  expectedPlates: 100, billablePlates: 95, servedPlates: 0, staff,
});

describe("India-time calendar model", () => {
  it("uses Asia/Kolkata business dates and 12-hour times", () => {
    expect(indiaDateKey("2026-12-27T19:00:00.000Z")).toBe("2026-12-28");
    expect(formatBusinessDate("2026-12-28")).toBe("28-12-2026");
    expect(formatBusinessTime("2026-12-27T19:00:00.000Z")).toMatch(/12:30\s*am/i);
  });

  it("builds complete month, week and day ranges", () => {
    expect(calendarMonthCells("2026-12-15")).toHaveLength(42);
    expect(calendarRange("2026-12-30", "week")).toEqual({ start: "2026-12-28", end: "2027-01-04" });
    expect(calendarRange("2026-12-31", "day")).toEqual({ start: "2026-12-31", end: "2027-01-01" });
    expect(shiftBusinessDate("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("detects overnight session and identifiable worker overlaps but permits different same-day bookings", () => {
    const assignment = { id: "worker-day-1", name: "Worker One", role: "Cook", identityKey: "9876543210", mobile: "9876543210", workDate: "2026-12-27" };
    const first = event("s1", "b1", "2026-12-27T18:30:00+05:30", "2026-12-28T00:30:00+05:30", [assignment]);
    const second = event("s2", "b2", "2026-12-28T00:00:00+05:30", "2026-12-28T02:00:00+05:30", [assignment]);
    const third = event("s3", "b3", "2026-12-28T10:00:00+05:30", "2026-12-28T12:00:00+05:30");
    const conflicts = findCalendarConflicts([first, second, third]);
    expect(conflicts.some((item) => item.kind === "session_overlap")).toBe(true);
    expect(conflicts.some((item) => item.kind === "staff_overlap")).toBe(true);
    expect(conflicts.some((item) => item.kind === "multiple_events" && item.date === "2026-12-28")).toBe(true);
  });

  it("shows every multi-day meal session on its service day and warns for overlapping sessions in one booking", () => {
    const breakfast = event("breakfast", "wedding", "2026-12-27T02:00:00.000Z", "2026-12-27T04:00:00.000Z");
    const lunch = event("lunch", "wedding", "2026-12-27T06:00:00.000Z", "2026-12-27T08:00:00.000Z");
    const dinner = event("dinner", "wedding", "2026-12-28T13:00:00.000Z", "2026-12-28T15:00:00.000Z");
    const overlap = event("overlap", "wedding", "2026-12-27T03:30:00.000Z", "2026-12-27T05:00:00.000Z");
    expect(calendarEventsForDate([breakfast, lunch, dinner], "2026-12-27")).toHaveLength(2);
    expect(calendarEventsForDate([breakfast, lunch, dinner], "2026-12-28")).toEqual([dinner]);
    expect(findCalendarConflicts([breakfast, overlap]).some((item) => item.kind === "session_overlap")).toBe(true);
  });
});
