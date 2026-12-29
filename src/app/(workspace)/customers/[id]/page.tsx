import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { PageLinkButton } from "@/components/page-link-button";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireOwner();
  const { data: customer } = await supabase.from("customers").select("id, customer_code, full_name, mobile, normalized_mobile, alternate_mobile, address, notes, revision, archived_at").eq("id", id).maybeSingle();
  if (!customer) notFound();
  const { data: bookings, error } = await supabase.from("bookings").select("id, booking_code, booking_type, function_type, booking_status, created_at").eq("customer_id", id).order("created_at", { ascending: false });
  const canArchive = (bookings ?? []).every((booking) => booking.booking_status === "completed" || booking.booking_status === "cancelled");
  const whatsapp = `https://wa.me/91${customer.normalized_mobile}`;
  const maps = customer.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(customer.address)}` : null;
  const bookingRows = (bookings ?? []).map((booking) => ({
    id: booking.id,
    cells: [<Link key={`${booking.id}-code`} href={`/bookings/${booking.id}`}>{booking.booking_code}</Link>, booking.function_type, formatDate(booking.created_at), <StatusTag key={`${booking.id}-status`} label={booking.booking_status} type={booking.booking_status === "completed" ? "green" : booking.booking_status === "cancelled" ? "red" : "blue"} />],
  }));
  return <PageContainer className="customer-page">
    <div className="booking-page__column">
      <PageHeader title={customer.full_name} current="Customer details" description={`${customer.customer_code} · Customer balances remain unavailable until approved payment posting is enabled.`} actions={<><PageLinkButton kind="tertiary" href={`/customers/${customer.id}/edit`} label="Edit customer" /><RecordActionsMenu entityType="customer" entityId={customer.id} label="customer" state={customer.archived_at ? "archived" : "active"} viewHref={`/customers/${customer.id}`} editHref={!customer.archived_at ? `/customers/${customer.id}/edit` : undefined} archiveEligible={canArchive} userEmail={user.email ?? undefined} /></>} />
      {customer.archived_at ? <InlineNotification kind="info" lowContrast hideCloseButton title="Archived customer" subtitle="Historical bookings and payment references are preserved. Restore this profile before using it for new bookings." /> : null}
      <section className="form-section" aria-labelledby="customer-contact-heading">
        <div className="form-section__heading"><h2 id="customer-contact-heading">Contact information</h2></div>
        <p><a href={`tel:+91${customer.normalized_mobile}`}>{customer.mobile}</a></p>
        {customer.alternate_mobile ? <p>Alternate: <a href={`tel:${customer.alternate_mobile}`}>{customer.alternate_mobile}</a></p> : null}
        {customer.address ? <p>{customer.address}</p> : <p>No address saved.</p>}
        {customer.notes ? <p>{customer.notes}</p> : null}
        <div className="booking-form__actions"><Button kind="tertiary" as="a" href={whatsapp} target="_blank" rel="noreferrer">Open WhatsApp</Button>{maps ? <Button kind="tertiary" as="a" href={maps} target="_blank" rel="noreferrer">Open Google Maps</Button> : null}{!customer.archived_at ? <PageLinkButton href={`/bookings/new?customer=${customer.id}`} label="New booking" /> : null}</div>
      </section>
      {error ? <p role="alert">Booking history could not be loaded.</p> : null}
      <section className="dashboard-section" aria-labelledby="customer-bookings-heading"><div className="dashboard-section__heading"><h2 id="customer-bookings-heading">Booking history</h2></div>{bookingRows.length ? <ResponsiveDataTable label="Customer booking history" headers={["Booking", "Function", "Created", "Status"]} rows={bookingRows} priorityColumns={[0, 1]} searchable pageSize={10} /> : <p>No bookings recorded.</p>}</section>
      <p>Total bookings: {bookingRows.length} · Completed: {(bookings ?? []).filter((booking) => booking.booking_status === "completed").length} · Upcoming/active: {(bookings ?? []).filter((booking) => booking.booking_status === "confirmed" || booking.booking_status === "in_progress").length}</p>
      <p>Payment history and outstanding balance are unavailable until Phase 3 payment posting is enabled.</p>
    </div>
  </PageContainer>;
}
