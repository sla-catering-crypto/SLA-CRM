import { InlineNotification, Tag } from "@carbon/react";
import { EmptyState, PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requirePermission } from "@/lib/auth/owner";
import { formatDate, formatTime, formatINR } from "@/lib/format/india";

interface AdminEvent {
  booking_id: string;
  booking_code: string;
  customer_name: string;
  function_type: string;
  event_start: string;
  event_end: string;
  venue: string;
  session_name: string;
  booking_status: string;
  assigned_staff_count: number;
}

interface StaffAssignment {
  booking_code: string;
  work_date: string;
  worker_role: string;
  venue: string;
  function_type: string;
  starts_at: string | null;
  ends_at: string | null;
  session_name: string | null;
  menu_items: Array<{ dish_name: string; food_type: string; category: string }>;
  own_salary: string | null;
  assignment_status: string;
}

function dateOnly(value: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(`${value}T00:00:00+05:30`));
}

export async function AdminRoleDashboard() {
  const { supabase } = await requirePermission("dashboard.view");
  const { data, error } = await supabase.rpc("get_admin_dashboard_events", { p_days_ahead: 14 });
  const events = (data ?? []) as AdminEvent[];
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const today = events.filter((event) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(event.event_start)) === todayKey);
  const rows: ResponsiveTableRow[] = events.map((event) => ({
    id: event.booking_id,
    searchText: `${event.booking_code} ${event.customer_name} ${event.function_type} ${event.venue}`,
    cells: [event.booking_code, event.customer_name, event.function_type, formatDate(event.event_start), `${formatTime(event.event_start)}–${formatTime(event.event_end)}`, event.venue, String(event.assigned_staff_count), <Tag key={`${event.booking_id}-status`} type={event.booking_status === "in_progress" ? "blue" : "green"}>{event.booking_status.replaceAll("_", " ")}</Tag>],
  }));

  return <PageContainer className="dashboard-page"><div className="dashboard-page__column">
    <PageHeader title="Operations dashboard" current="Dashboard" description="Today’s confirmed events and the next two weeks of operational work." />
    {error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Event schedule unavailable" subtitle="The hosted Phase 9 read policy or dashboard function is not installed and verified." /> : null}
    <section className="summary-grid" aria-label="Operational summary">
      <SummaryTile label="Events today" detail="Confirmed and in progress">{error ? "Unavailable" : String(today.length)}</SummaryTile>
      <SummaryTile label="Upcoming events" detail="Next 14 days">{error ? "Unavailable" : String(events.length)}</SummaryTile>
      <SummaryTile label="Staff assignments" detail="Upcoming confirmed work">{error ? "Unavailable" : String(events.reduce((sum, event) => sum + Number(event.assigned_staff_count), 0))}</SummaryTile>
    </section>
    {rows.length ? <ResponsiveDataTable headers={["Booking", "Customer", "Event", "Date", "Time", "Venue", "Staff", "Status"]} rows={rows} label="Upcoming events" searchable pageSize={8} priorityColumns={[0,1,3]} /> : !error ? <EmptyState title="No upcoming confirmed events" description="No confirmed event sessions are scheduled during the next 14 days." /> : null}
  </div></PageContainer>;
}

export async function StaffRoleDashboard() {
  const { supabase } = await requirePermission("bookings.view_assigned");
  const { data, error } = await supabase.rpc("get_my_staff_dashboard");
  const assignments = (data ?? []) as StaffAssignment[];
  const rows: ResponsiveTableRow[] = assignments.map((item, index) => ({
    id: `${item.booking_code}-${item.work_date}-${index}`,
    searchText: `${item.booking_code} ${item.function_type} ${item.worker_role} ${item.venue}`,
    cells: [item.booking_code, item.function_type, dateOnly(item.work_date), item.starts_at ? `${formatTime(item.starts_at)}${item.ends_at ? `–${formatTime(item.ends_at)}` : ""}` : "Time to be confirmed", item.venue, item.worker_role, item.menu_items.map((dish) => dish.dish_name).join(", ") || "Menu details pending", item.own_salary === null ? "Not enabled" : formatINR(item.own_salary)],
  }));
  return <PageContainer className="dashboard-page"><div className="dashboard-page__column">
    <PageHeader title="My assigned events" current="Dashboard" description="Only events explicitly linked to your verified Staff profile appear here." />
    {error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Assignments unavailable" subtitle="The hosted Phase 9 staff link or scoped read function is not installed and verified." /> : null}
    {rows.length ? <ResponsiveDataTable headers={["Booking", "Event", "Work date", "Reporting time", "Approved venue", "Responsibility", "Menu", "Own wage"]} rows={rows} label="My assigned events" searchable pageSize={8} priorityColumns={[1,2,3]} /> : !error ? <EmptyState title="No assigned events" description="A Super Admin must link this Staff profile to verified worker records before assigned event details are available." /> : null}
    <p className="dashboard-role-note">Customer directory and other staff wage details are not included in this view.</p>
  </div></PageContainer>;
}
