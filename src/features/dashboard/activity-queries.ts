import type { SupabaseClient } from "@supabase/supabase-js";

export function loadDashboardCompletionCount(supabase: SupabaseClient, now: Date) {
  // Filtering an embedded relationship requires it in SELECT, even for HEAD.
  // !inner also ensures that only sessions belonging to confirmed bookings count.
  return supabase.from("booking_sessions").select("id,bookings!inner(id)", { count: "exact", head: true })
    .lt("ends_at", now.toISOString()).eq("session_status", "scheduled").eq("bookings.booking_status", "confirmed");
}
