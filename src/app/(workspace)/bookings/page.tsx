import Link from "next/link";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { NewRecordButton } from "@/components/new-record-button";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export default async function BookingsPage() {
  const { supabase, user } = await requireOwner();
  const { data, error } = await supabase.from("bookings")
    .select("id, booking_code, booking_type, function_type, default_venue, booking_status, created_at, customers(full_name)")
    .order("created_at", { ascending: false }).limit(100);
  const lifecycle = await supabase.from("record_lifecycle").select("entity_type,entity_id,current_state").in("entity_type", ["booking", "outside_vanta"]).in("current_state", ["archived", "recycle_bin", "permanently_deleted"]);
  const hidden = new Set((lifecycle.data ?? []).map((record) => `${record.entity_type}:${record.entity_id}`));
  const visible = (data ?? []).filter((booking) => !hidden.has(`${booking.booking_type === "outside_vanta" ? "outside_vanta" : "booking"}:${booking.id}`));
  const rows = visible.map((booking) => {
    const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
    const base = booking.booking_type === "outside_vanta" ? "/outside-vanta" : "/bookings";
    return {
      id: booking.id,
      searchText: `${booking.booking_code} ${booking.function_type} ${booking.default_venue} ${customer?.full_name ?? ""} ${booking.booking_status}`,
      cells: [<Link key={`${booking.id}-code`} href={`${base}/${booking.id}`}>{booking.booking_code}</Link>, customer?.full_name ?? "Customer unavailable", booking.function_type, formatDate(booking.created_at), <StatusTag key={`${booking.id}-status`} label={booking.booking_status} type={booking.booking_status === "completed" ? "green" : booking.booking_status === "cancelled" ? "red" : booking.booking_status === "draft" ? "warm-gray" : "blue"} />, <RecordActionsMenu key={`${booking.id}-record-actions`} entityType={booking.booking_type === "outside_vanta" ? "outside_vanta" : "booking"} entityId={booking.id} label="booking" viewHref={`${base}/${booking.id}`} editHref={booking.booking_status === "draft" ? `${base}/${booking.id}/edit` : undefined} archiveEligible={booking.booking_status === "completed" || booking.booking_status === "cancelled"} userEmail={user.email ?? undefined} />],
    };
  });
  return <PageContainer className="customer-page"><div className="booking-page__column">
    <PageHeader title="Bookings" current="Bookings" description="Customer bookings and their independently scheduled meal sessions." actions={<NewRecordButton href="/bookings/new" label="New booking" />} />
    {error ? <p role="alert">Bookings could not be loaded. Check migration status and try again.</p> : rows.length ? <ResponsiveDataTable label="Bookings" headers={["Booking", "Customer", "Function", "Created", "Status", "Record actions"]} rows={rows} searchable pageSize={10} priorityColumns={[0, 1, 5]} /> : <div className="empty-state"><h2>No bookings yet</h2><p>Create a draft booking to record its customer and meal sessions.</p><NewRecordButton href="/bookings/new" label="New booking" /></div>}
  </div></PageContainer>;
}
