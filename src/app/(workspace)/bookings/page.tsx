import Link from "next/link";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { NewRecordButton } from "@/components/new-record-button";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate } from "@/lib/format/india";

export default async function BookingsPage() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.from("bookings")
    .select("id, booking_code, function_type, default_venue, booking_status, created_at, customers(full_name)")
    .order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []).map((booking) => {
    const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
    return {
      id: booking.id,
      searchText: `${booking.booking_code} ${booking.function_type} ${booking.default_venue} ${customer?.full_name ?? ""} ${booking.booking_status}`,
      cells: [<Link key={`${booking.id}-code`} href={`/bookings/${booking.id}`}>{booking.booking_code}</Link>, customer?.full_name ?? "Customer unavailable", booking.function_type, formatDate(booking.created_at), <StatusTag key={`${booking.id}-status`} label={booking.booking_status} type={booking.booking_status === "completed" ? "green" : booking.booking_status === "cancelled" ? "red" : booking.booking_status === "draft" ? "warm-gray" : "blue"} />],
    };
  });
  return <PageContainer className="customer-page"><div className="booking-page__column">
    <PageHeader title="Bookings" current="Bookings" description="Customer bookings and their independently scheduled meal sessions." actions={<NewRecordButton href="/bookings/new" label="New booking" />} />
    {error ? <p role="alert">Bookings could not be loaded. Check migration status and try again.</p> : rows.length ? <ResponsiveDataTable label="Bookings" headers={["Booking", "Customer", "Function", "Created", "Status"]} rows={rows} searchable pageSize={10} priorityColumns={[0, 1]} /> : <div className="empty-state"><h2>No bookings yet</h2><p>Create a draft booking to record its customer and meal sessions.</p><NewRecordButton href="/bookings/new" label="New booking" /></div>}
  </div></PageContainer>;
}
