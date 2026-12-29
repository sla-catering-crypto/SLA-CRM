import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { NewRecordButton } from "@/components/new-record-button";
import { PageActionsMenu } from "@/components/page-actions-menu";
import { OutsideVantaDirectory, type OutsideVantaEventRow } from "@/features/outside-vanta/outside-vanta-directory";
import { requireOwner } from "@/lib/auth/owner";
import { formatINR } from "@/lib/format/india";
import { calculateCustomerBalance, calculateNetCollections } from "@/lib/money/booking";
import { calculateWageBalances, summarizeWages } from "@/lib/money/staff-wages";

type BookingRow = {
  id: string; booking_code: string; function_type: string; default_venue: string; booking_status: string;
  vehicle_charge: string; additional_charges: string; discount: string; pricing_snapshot: Record<string, unknown> | null;
  customers: { full_name: string; mobile: string } | { full_name: string; mobile: string }[] | null;
};

export default async function OutsideVantaPage() {
  const { supabase, user } = await requireOwner();
  const { data: bookings, error } = await supabase.from("bookings")
    .select("id, booking_code, function_type, default_venue, booking_status, vehicle_charge, additional_charges, discount, pricing_snapshot, customers(full_name, mobile)")
    .eq("booking_type", "outside_vanta").order("created_at", { ascending: false }).limit(200);
  const lifecycle = await supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "outside_vanta").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]);
  const hidden = new Set((lifecycle.data ?? []).map((row) => row.entity_id));
  const bookingRows = ((bookings ?? []) as BookingRow[]).filter((booking) => !hidden.has(booking.id));
  const ids = bookingRows.map((booking) => booking.id);
  const [sessionResult, staffResult, expenseResult, movementResult, readinessResult] = await Promise.all([
    ids.length ? supabase.from("booking_sessions").select("id, booking_id, starts_at, session_status").in("booking_id", ids).order("starts_at") : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("booking_staff").select("id, booking_id, agreed_salary, assignment_status").in("booking_id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("expenses").select("id, booking_id, source_id, amount, status").eq("source_type", "booking_staff").in("booking_id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("money_movements").select("id, booking_id, expense_id, movement_type, amount, original_transaction_id").in("booking_id", ids) : Promise.resolve({ data: [], error: null }),
    supabase.rpc("get_phase4_readiness"),
  ]);
  const sessions = sessionResult.data ?? [];
  const staff = staffResult.data ?? [];
  const expenses = expenseResult.data ?? [];
  const movements = movementResult.data ?? [];
  const readiness = typeof readinessResult.data === "object" && readinessResult.data !== null ? readinessResult.data as Record<string, unknown> : null;
  const phase4Ready = readiness?.transactions_available === true;
  const expensesById = new Map(expenses.map((expense) => [expense.id, expense]));
  const staffByBooking = new Map<string, typeof staff>();
  for (const assignment of staff) staffByBooking.set(assignment.booking_id, [...(staffByBooking.get(assignment.booking_id) ?? []), assignment]);
  const sessionsByBooking = new Map<string, typeof sessions>();
  for (const session of sessions) sessionsByBooking.set(session.booking_id, [...(sessionsByBooking.get(session.booking_id) ?? []), session]);
  const paymentsByBooking = new Map<string, typeof movements>();
  for (const movement of movements) paymentsByBooking.set(movement.booking_id, [...(paymentsByBooking.get(movement.booking_id) ?? []), movement]);
  const paymentRows = movements.filter((movement) => movement.movement_type === "staff_salary_payment" || movement.movement_type === "reversal");
  const wageBalances = calculateWageBalances(staff.map((assignment) => {
    const expense = expenses.find((item) => item.source_id === assignment.id && item.status === "incurred");
    return { id: assignment.id, agreedSalary: assignment.agreed_salary, incurred: Boolean(expense) };
  }), paymentRows.flatMap((movement) => {
    const expense = movement.expense_id ? expensesById.get(movement.expense_id) : undefined;
    if (!expense) return [];
    return [{ id: movement.id, assignmentId: expense.source_id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id }];
  }));
  const eventRows: OutsideVantaEventRow[] = bookingRows.map((booking) => {
    const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
    const eventSessions = sessionsByBooking.get(booking.id) ?? [];
    const eventStaff = staffByBooking.get(booking.id) ?? [];
    const eventMovements = paymentsByBooking.get(booking.id) ?? [];
    const total = typeof booking.pricing_snapshot?.grand_total_pre_tax === "string" || typeof booking.pricing_snapshot?.grand_total_pre_tax === "number"
      ? String(booking.pricing_snapshot.grand_total_pre_tax) : null;
    const netCollections = calculateNetCollections(eventMovements.map((movement) => ({
      id: movement.id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id,
    })));
    const balance = total === null ? null : calculateCustomerBalance(total, netCollections);
    const agreedStaffCost = eventStaff.reduce((sum, assignment) => sum.plus(assignment.agreed_salary), new Decimal(0)).toFixed(2);
    const firstDate = eventSessions[0]?.starts_at ? new Date(eventSessions[0].starts_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "";
    return {
      id: booking.id, bookingCode: booking.booking_code, customerName: customer?.full_name ?? "Customer unavailable",
      mobile: customer?.mobile ?? "—", eventDate: firstDate, location: booking.default_venue,
      staffCount: eventStaff.length, customerCharge: total, staffCost: agreedStaffCost,
      customerOutstanding: balance?.outstanding ?? null, bookingStatus: booking.booking_status,
      paymentStatus: balance === null ? "unavailable" : balance.outstanding === "0.00" ? "paid" : netCollections === "0.00" ? "unpaid" : "partial",
    };
  });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const upcoming = eventRows.filter((event) => event.eventDate >= today && !["completed", "cancelled"].includes(event.bookingStatus)).length;
  const completed = eventRows.filter((event) => event.bookingStatus === "completed").length;
  const customerOutstanding = eventRows.filter((event) => !["draft", "cancelled"].includes(event.bookingStatus) && event.customerOutstanding !== null)
    .reduce((sum, event) => sum.plus(event.customerOutstanding ?? "0"), new Decimal(0)).toFixed(2);
  const pendingWages = summarizeWages(wageBalances).pending;
  const dataUnavailable = Boolean(error || staffResult.error || expenseResult.error || movementResult.error || sessionResult.error);

  return <PageContainer className="outside-vanta-page"><div className="booking-page__column">
    <PageHeader title="Outside Vanta" current="Outside Vanta" actions={<PageActionsMenu primary={{ label: "New event", href: "/outside-vanta/new" }} secondary={[{ label: "Assignments and wages", href: "/outside-vanta/staff-payments" }]} />} />
    {dataUnavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Some event financial data is unavailable" subtitle="The Phase 4 migration may not be installed or owner read policies may be incomplete. No missing values are replaced with estimates." /> : null}
    {!phase4Ready ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Financial posting is locked" subtitle="Outside Vanta confirmation and wage payments stay disabled until the Phase 3.14 hosted checks pass and the Phase 4 gate is enabled." /> : null}
    <section className="summary-grid" aria-label="Outside Vanta overview">
      <SummaryTile label="Upcoming events" detail="Scheduled future events">{error ? "Unavailable" : upcoming}</SummaryTile>
      <SummaryTile label="Completed events" detail="Events marked completed">{error ? "Unavailable" : completed}</SummaryTile>
      <SummaryTile label="Customer outstanding" detail="Confirmed event balances">{dataUnavailable ? "Unavailable" : formatINR(customerOutstanding)}</SummaryTile>
      <SummaryTile label="Staff wages pending" detail="Incurred wage obligations only">{staffResult.error || expenseResult.error || movementResult.error ? "Unavailable" : formatINR(pendingWages)}</SummaryTile>
    </section>
    {error ? <p role="alert">Outside Vanta events could not be loaded. Check owner access and hosted database setup.</p> : eventRows.length ? <OutsideVantaDirectory events={eventRows} userEmail={user.email ?? undefined} /> : <div className="empty-state"><h2>No Outside Vanta events yet</h2><p>Create an event draft to reuse customer details, meal sessions and the existing payment workflow.</p><NewRecordButton href="/outside-vanta/new" label="Create Outside Vanta event" /></div>}
  </div></PageContainer>;
}
