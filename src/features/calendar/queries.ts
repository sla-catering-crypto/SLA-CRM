import type { SupabaseClient } from "@supabase/supabase-js";
import type { CalendarEvent, CalendarStaff } from "./model";

type Range = { start: string; end: string };
type StaffRow = {
  booking_session_id: string;
  staff_assignment_id: string;
  booking_staff: { id: string; worker_name: string; worker_role: string; worker_identity_key: string; mobile_number: string | null; work_date: string } | null;
};

export async function getCalendarEvents(supabase: SupabaseClient, range: Range): Promise<{ events: CalendarEvent[]; error: boolean }> {
  const startAt = `${range.start}T00:00:00+05:30`;
  const endAt = `${range.end}T00:00:00+05:30`;
  const { data, error } = await supabase.from("booking_sessions")
    .select("id,session_code,session_name,meal_type,starts_at,ends_at,venue_override,expected_plates,billable_plates,served_plates,session_status,bookings!inner(id,booking_code,function_type,default_venue,location_url,booking_type,booking_status,customers!inner(id,full_name,mobile))")
    .lt("starts_at", endAt).gt("ends_at", startAt).order("starts_at", { ascending: true }).limit(1500);
  if (error) return { events: [], error: true };
  const rawRows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  const ids = rawRows.map((row) => String(row.id));
  const staffMap = new Map<string, CalendarStaff[]>();
  if (ids.length) {
    const { data: staffRows } = await supabase.from("booking_staff_sessions")
      .select("booking_session_id,staff_assignment_id,booking_staff!inner(id,worker_name,worker_role,worker_identity_key,mobile_number,work_date)")
      .in("booking_session_id", ids);
    for (const raw of (staffRows ?? []) as unknown as StaffRow[]) {
      if (!raw.booking_staff) continue;
      const staff = raw.booking_staff;
      const value: CalendarStaff = { id: raw.staff_assignment_id, name: staff.worker_name, role: staff.worker_role, identityKey: staff.worker_identity_key, mobile: staff.mobile_number, workDate: staff.work_date };
      staffMap.set(raw.booking_session_id, [...(staffMap.get(raw.booking_session_id) ?? []), value]);
    }
  }
  const events = rawRows.flatMap((row): CalendarEvent[] => {
    const relation = row.bookings;
    const booking = (Array.isArray(relation) ? relation[0] : relation) as Record<string, unknown> | null;
    const customerRelation = booking?.customers;
    const customer = (Array.isArray(customerRelation) ? customerRelation[0] : customerRelation) as Record<string, unknown> | null;
    if (!booking || !customer) return [];
    const bookingStatus = String(booking.booking_status) as CalendarEvent["bookingStatus"];
    const sessionStatus = String(row.session_status) as CalendarEvent["sessionStatus"];
    return [{
      id: String(row.id), bookingId: String(booking.id), bookingCode: String(booking.booking_code),
      customerId: String(customer.id), customerName: String(customer.full_name), customerMobile: String(customer.mobile),
      functionType: String(booking.function_type), bookingType: String(booking.booking_type) === "outside_vanta" ? "outside_vanta" : "regular",
      bookingStatus, sessionStatus, sessionCode: String(row.session_code), sessionName: String(row.session_name), mealType: String(row.meal_type),
      startsAt: String(row.starts_at), endsAt: String(row.ends_at), venue: String(row.venue_override || booking.default_venue || ""),
      locationUrl: String(booking.location_url || ""), expectedPlates: Number(row.expected_plates ?? 0),
      billablePlates: Number(row.billable_plates ?? 0), servedPlates: Number(row.served_plates ?? 0), staff: staffMap.get(String(row.id)) ?? [],
    }];
  });
  return { events, error: false };
}
