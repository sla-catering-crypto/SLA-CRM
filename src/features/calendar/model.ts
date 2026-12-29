export type CalendarStaff = {
  id: string;
  name: string;
  role: string;
  identityKey: string;
  mobile: string | null;
  workDate: string;
};

export type CalendarEvent = {
  id: string;
  bookingId: string;
  bookingCode: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  functionType: string;
  bookingType: "regular" | "outside_vanta";
  bookingStatus: "draft" | "confirmed" | "in_progress" | "completed" | "cancelled";
  sessionStatus: "scheduled" | "completed" | "cancelled";
  sessionCode: string;
  sessionName: string;
  mealType: string;
  startsAt: string;
  endsAt: string;
  venue: string;
  locationUrl: string;
  expectedPlates: number;
  billablePlates: number;
  servedPlates: number;
  staff: CalendarStaff[];
};

export type CalendarConflict = {
  kind: "session_overlap" | "staff_overlap" | "multiple_events";
  date: string;
  eventIds: string[];
  message: string;
};

export function indiaDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const valueOf = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${valueOf("year")}-${valueOf("month")}-${valueOf("day")}`;
}

export function isValidBusinessDateKey(key: string | undefined): key is string {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [year, month, day] = key.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  return value.getUTCFullYear() === year && value.getUTCMonth() === month - 1 && value.getUTCDate() === day;
}

export function parseBusinessDate(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function shiftBusinessDate(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + days));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

export function calendarRange(key: string, view: "month" | "week" | "day" | "agenda") {
  if (view === "day") return { start: key, end: shiftBusinessDate(key, 1) };
  const date = parseBusinessDate(key);
  if (view === "week") {
    const mondayOffset = (date.getUTCDay() + 6) % 7;
    const start = shiftBusinessDate(key, -mondayOffset);
    return { start, end: shiftBusinessDate(start, 7) };
  }
  if (view === "agenda") return { start: key, end: shiftBusinessDate(key, 31) };
  const first = `${key.slice(0, 7)}-01`;
  const month = Number(key.slice(5, 7));
  const end = month === 12 ? `${Number(key.slice(0, 4)) + 1}-01-01` : `${key.slice(0, 4)}-${String(month + 1).padStart(2, "0")}-01`;
  return { start: first, end };
}

export function calendarMonthCells(key: string): string[] {
  const first = `${key.slice(0, 7)}-01`;
  const firstDate = parseBusinessDate(first);
  const offset = (firstDate.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => shiftBusinessDate(first, index - offset));
}

export function calendarEventsForDate(events: CalendarEvent[], key: string): CalendarEvent[] {
  const start = new Date(`${key}T00:00:00+05:30`).getTime();
  const end = new Date(`${shiftBusinessDate(key, 1)}T00:00:00+05:30`).getTime();
  return events.filter((event) => Date.parse(event.startsAt) < end && Date.parse(event.endsAt) > start);
}

export function formatBusinessDate(key: string, options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }) {
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return "Date unavailable";
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (options.day === "2-digit" && options.month === "2-digit" && options.year === "numeric") {
    return `${String(day).padStart(2, "0")}-${String(month).padStart(2, "0")}-${year}`;
  }
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options }).format(date);
}

export function formatBusinessTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true,
  }).format(date);
}

export function findCalendarConflicts(events: CalendarEvent[]): CalendarConflict[] {
  const result: CalendarConflict[] = [];
  const seen = new Set<string>();
  const add = (conflict: CalendarConflict) => {
    const key = `${conflict.kind}:${[...conflict.eventIds].sort().join(":")}:${conflict.date}`;
    if (!seen.has(key)) { seen.add(key); result.push(conflict); }
  };
  const active = events.filter((event) => event.bookingStatus !== "cancelled" && event.sessionStatus !== "cancelled");
  for (let leftIndex = 0; leftIndex < active.length; leftIndex += 1) {
    const left = active[leftIndex];
    for (let rightIndex = leftIndex + 1; rightIndex < active.length; rightIndex += 1) {
      const right = active[rightIndex];
      const overlaps = Date.parse(left.startsAt) < Date.parse(right.endsAt) && Date.parse(left.endsAt) > Date.parse(right.startsAt);
      if (overlaps) {
        add({ kind: "session_overlap", date: indiaDateKey(left.startsAt), eventIds: [left.id, right.id], message: `${left.bookingCode} · ${left.sessionName} overlaps ${right.bookingCode} · ${right.sessionName}.` });
      }
      if (overlaps) {
        const common = left.staff.filter((first) => first.mobile && right.staff.some((second) => second.mobile === first.mobile));
        for (const worker of common) {
          add({ kind: "staff_overlap", date: indiaDateKey(left.startsAt), eventIds: [left.id, right.id], message: `${worker.name} is assigned to overlapping meal sessions.` });
        }
      }
    }
  }
  const byDate = new Map<string, CalendarEvent[]>();
  for (const event of active) {
    const date = indiaDateKey(event.startsAt);
    byDate.set(date, [...(byDate.get(date) ?? []), event]);
  }
  for (const [date, rows] of byDate) {
    const bookings = new Set(rows.map((row) => row.bookingId));
    if (bookings.size > 1) add({ kind: "multiple_events", date, eventIds: rows.map((row) => row.id), message: `${bookings.size} bookings are scheduled on this date. This is informational and does not block the bookings.` });
  }
  return result;
}
