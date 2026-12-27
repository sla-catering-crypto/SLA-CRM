import { InlineNotification } from "@carbon/react";
import Decimal from "decimal.js";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { NewRecordButton } from "@/components/new-record-button";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR, formatTime } from "@/lib/format/india";
import { calculateCustomerBalance, calculateNetCollections } from "@/lib/money/booking";
import { calculateWageBalances, summarizeWages } from "@/lib/money/staff-wages";
import Link from "next/link";

function istDateKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function istBoundary(date: string) {
  return `${date}T00:00:00+05:30`;
}

async function readAllRows<T>(loadPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await loadPage(from, from + 499);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < 500) return { data: rows, error: null };
  }
}

export async function Dashboard() {
  const { supabase } = await requireOwner();
  const now = new Date();
  const today = istDateKey(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  const tomorrowDate = new Date(`${today}T00:00:00+05:30`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrow = istDateKey(tomorrowDate);
  const weekEndDate = new Date(`${today}T00:00:00+05:30`);
  weekEndDate.setUTCDate(weekEndDate.getUTCDate() + 7);
  const weekEnd = istDateKey(weekEndDate);
  const [{ count: customers, error: customerError }, { count: monthlyBookings, error: bookingError }, { data: todaySessions, error: todayError }, { data: upcomingSessions, error: upcomingError }, { count: pendingCompletion, error: pendingError }] = await Promise.all([
    supabase.from("customers").select("id", { count: "exact", head: true }).is("archived_at", null),
    supabase.from("bookings").select("id", { count: "exact", head: true }).gte("created_at", istBoundary(monthStart)),
    supabase.from("booking_sessions").select("id, session_name, meal_type, starts_at, ends_at, bookings!inner(booking_code, booking_status, default_venue, customers(full_name))").gte("starts_at", istBoundary(today)).lt("starts_at", istBoundary(tomorrow)).eq("session_status", "scheduled").eq("bookings.booking_status", "confirmed").order("starts_at").limit(20),
    supabase.from("booking_sessions").select("id, session_name, meal_type, starts_at, ends_at, bookings!inner(booking_code, booking_status, default_venue, customers(full_name))").gte("starts_at", istBoundary(tomorrow)).lt("starts_at", istBoundary(weekEnd)).eq("session_status", "scheduled").eq("bookings.booking_status", "confirmed").order("starts_at").limit(30),
    supabase.from("booking_sessions").select("id, bookings!inner(id)", { count: "exact", head: true }).lt("ends_at", now.toISOString()).eq("session_status", "scheduled").eq("bookings.booking_status", "confirmed"),
  ]);
  const [financialBookingResult, movementResult, adjustmentResult] = await Promise.all([
    readAllRows((from, to) => supabase.from("bookings").select("id, booking_status, pricing_snapshot")
      .in("booking_status", ["confirmed", "in_progress", "completed", "cancelled"]).order("id").range(from, to)),
    readAllRows((from, to) => supabase.from("money_movements").select("id, booking_id, movement_type, amount, original_transaction_id")
      .order("id").range(from, to)),
    readAllRows((from, to) => supabase.from("booking_adjustments").select("id, booking_id, adjustment_type, amount, created_at")
      .eq("adjustment_type", "cancellation").order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
  ]);
  const [outsideSessionsResult, staffResult, staffExpenseResult, staffMovementResult] = await Promise.all([
    readAllRows((from, to) => supabase.from("booking_sessions").select("booking_id, bookings!inner(booking_type, booking_status)")
      .gte("starts_at", istBoundary(today)).in("bookings.booking_type", ["outside_vanta"])
      .in("bookings.booking_status", ["confirmed", "in_progress"]).eq("session_status", "scheduled")
      .order("id").range(from, to)),
    readAllRows((from, to) => supabase.from("booking_staff").select("id, booking_id, worker_name, work_date, agreed_salary, assignment_status")
      .neq("assignment_status", "cancelled").order("id").range(from, to)),
    readAllRows((from, to) => supabase.from("expenses").select("id, source_id, amount, status")
      .eq("source_type", "booking_staff").eq("status", "incurred").order("id").range(from, to)),
    readAllRows((from, to) => supabase.from("money_movements").select("id, expense_id, movement_type, amount, original_transaction_id")
      .in("movement_type", ["staff_salary_payment", "reversal"]).not("expense_id", "is", null).order("id").range(from, to)),
  ]);
  const financialBookings = financialBookingResult.data ?? [];
  const movements = movementResult.data ?? [];
  const adjustments = adjustmentResult.data ?? [];
  const staffRows = staffResult.data ?? [];
  const staffExpenses = staffExpenseResult.data ?? [];
  const staffMovements = staffMovementResult.data ?? [];
  const staffExpenseById = new Map(staffExpenses.map((expense) => [expense.id, expense]));
  const staffAssignmentWithExpense = new Set(staffExpenses.map((expense) => String(expense.source_id)));
  const wageBalances = calculateWageBalances(staffRows.map((assignment) => ({
    id: assignment.id, agreedSalary: assignment.agreed_salary,
    incurred: assignment.assignment_status === "work_confirmed" && staffAssignmentWithExpense.has(String(assignment.id)),
  })), staffMovements.flatMap((movement) => {
    const expense = movement.expense_id ? staffExpenseById.get(movement.expense_id) : undefined;
    return expense ? [{ id: movement.id, assignmentId: expense.source_id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id }] : [];
  }));
  const wageTotals = summarizeWages(wageBalances);
  const wageByAssignment = new Map(wageBalances.map((wage) => [wage.assignmentId, wage]));
  const todayStaff = staffRows.filter((assignment) => assignment.work_date === today);
  const todayStaffPending = todayStaff.reduce((sum, assignment) => {
    const wage = wageByAssignment.get(assignment.id);
    return wage && assignment.assignment_status === "work_confirmed" ? sum.plus(wage.pending) : sum;
  }, new Decimal(0)).toFixed(2);
  const upcomingOutsideIds = new Set((outsideSessionsResult.data ?? []).map((session) => session.booking_id));
  const phase4Unavailable = Boolean(staffResult.error || staffExpenseResult.error || staffMovementResult.error || outsideSessionsResult.error);
  let financialUnavailable = Boolean(financialBookingResult.error || movementResult.error || adjustmentResult.error);
  let financialSummary = { collections: "0.00", outstanding: "0.00", credit: "0.00" };
  if (!financialUnavailable) {
    try {
      const retainedByBooking = new Map<string, string>();
      for (const adjustment of adjustments) {
        if (!retainedByBooking.has(adjustment.booking_id)) retainedByBooking.set(adjustment.booking_id, adjustment.amount);
      }
      let collections = new Decimal(0);
      let outstanding = new Decimal(0);
      let credit = new Decimal(0);
      const movementsByBooking = new Map<string, typeof movements>();
      for (const movement of movements) {
        if (!movement.booking_id) continue;
        const key = String(movement.booking_id);
        const current = movementsByBooking.get(key) ?? [];
        current.push(movement);
        movementsByBooking.set(key, current);
      }
      for (const booking of financialBookings) {
        const snapshotTotal = booking.pricing_snapshot && typeof booking.pricing_snapshot === "object"
          ? (booking.pricing_snapshot as Record<string, unknown>).grand_total_pre_tax
          : undefined;
        const totalInput = booking.booking_status === "cancelled"
          ? retainedByBooking.get(booking.id)
          : typeof snapshotTotal === "string" || typeof snapshotTotal === "number" ? String(snapshotTotal) : undefined;
        if (totalInput === undefined) throw new TypeError("A confirmed booking is missing its financial snapshot.");
        const bookingMovements = (movementsByBooking.get(String(booking.id)) ?? [])
          .map((movement) => ({
            id: movement.id,
            movementType: movement.movement_type as "customer_advance" | "customer_payment" | "refund" | "reversal",
            amount: movement.amount,
            originalTransactionId: movement.original_transaction_id,
          }));
        const net = calculateNetCollections(bookingMovements);
        const balance = calculateCustomerBalance(totalInput, net);
        collections = collections.plus(net);
        outstanding = outstanding.plus(balance.outstanding);
        credit = credit.plus(balance.credit);
      }
      financialSummary = { collections: collections.toFixed(2), outstanding: outstanding.toFixed(2), credit: credit.toFixed(2) };
    } catch {
      financialUnavailable = true;
    }
  }
  const coreUnavailable = Boolean(customerError || bookingError || todayError || upcomingError || pendingError);
  const summary = [
    { label: "Active customers", value: coreUnavailable ? "Unavailable" : String(customers ?? 0), detail: "Customer records" },
    { label: "Bookings created this month", value: coreUnavailable ? "Unavailable" : String(monthlyBookings ?? 0), detail: "Created in the current IST month" },
    { label: "Today's meal sessions", value: coreUnavailable ? "Unavailable" : String(todaySessions?.length ?? 0), detail: "Confirmed and scheduled" },
    { label: "Upcoming sessions", value: coreUnavailable ? "Unavailable" : String(upcomingSessions?.length ?? 0), detail: "Next seven days" },
  ];
  const sessionRows = (todaySessions ?? []).map((session) => {
    const booking = Array.isArray(session.bookings) ? session.bookings[0] : session.bookings;
    const relatedCustomer = booking?.customers;
    const customer = Array.isArray(relatedCustomer) ? relatedCustomer[0] : relatedCustomer;
    return { id: session.id, cells: [booking?.booking_code ?? "Unavailable", customer?.full_name ?? "Customer unavailable", `${session.session_name} · ${session.meal_type.replaceAll("_", " ")}`, formatTime(session.starts_at), booking?.default_venue ?? ""] };
  });
  const upcomingRows = (upcomingSessions ?? []).map((session) => {
    const booking = Array.isArray(session.bookings) ? session.bookings[0] : session.bookings;
    const relatedCustomer = booking?.customers;
    const customer = Array.isArray(relatedCustomer) ? relatedCustomer[0] : relatedCustomer;
    return { id: session.id, cells: [booking?.booking_code ?? "Unavailable", customer?.full_name ?? "Customer unavailable", session.session_name, formatDate(session.starts_at), formatTime(session.starts_at)] };
  });
  return <PageContainer className="dashboard-page">
    <div className="dashboard-page__column">
      <PageHeader title="Dashboard" current="Dashboard" description="Confirmed catering work and customer activity." actions={<><NewRecordButton href="/customers" label="New customer" kind="tertiary" showIcon={false} /><NewRecordButton href="/bookings/new" label="New booking" /></>} />
      {coreUnavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Some operational data is unavailable" subtitle="The Phase 3 migration or owner RLS verification may be incomplete. No synthetic counts are shown." /> : null}
      <section className="summary-grid" aria-label="Current business activity">
        {summary.map((item) => <SummaryTile key={item.label} label={item.label} detail={item.detail}><span>{item.value}</span></SummaryTile>)}
      </section>
      <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Today&apos;s meal sessions</h2></div>{sessionRows.length ? <ResponsiveDataTable label="Today's confirmed meal sessions" headers={["Booking", "Customer", "Session", "Time (IST)", "Venue"]} rows={sessionRows} searchable pageSize={10} priorityColumns={[0, 2]} /> : <p>{coreUnavailable ? "Session data is unavailable." : "No confirmed meal sessions scheduled today."}</p>}</section>
      <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Upcoming sessions</h2></div>{upcomingRows.length ? <ResponsiveDataTable label="Upcoming confirmed meal sessions" headers={["Booking", "Customer", "Session", "Date", "Time (IST)"]} rows={upcomingRows} searchable pageSize={10} priorityColumns={[0, 2]} /> : <p>{coreUnavailable ? "Upcoming session data is unavailable." : "No confirmed meal sessions in the next seven days."}</p>}</section>
      <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Financial activity</h2></div>
        {financialUnavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Financial totals are unavailable" subtitle="Check the hosted Phase 3.12 migration and owner read policies. No sample totals are shown." /> : null}
        <InlineNotification kind="info" lowContrast hideCloseButton title="Earned revenue allocation needs an owner decision" subtitle="Session completion is recorded. Revenue recognition stays unavailable until booking-level charges and discounts have an approved session allocation." />
        <div className="summary-grid"><SummaryTile label="Customer collections" detail="Posted receipts less refunds and reversals"><span>{financialUnavailable ? "Unavailable" : formatINR(financialSummary.collections)}</span></SummaryTile><SummaryTile label="Earned revenue" detail="Waiting for approved session allocation"><span>Unavailable</span></SummaryTile><SummaryTile label="Customer outstanding" detail="Confirmed totals and approved cancellation retention"><span>{financialUnavailable ? "Unavailable" : formatINR(financialSummary.outstanding)}</span></SummaryTile><SummaryTile label="Customer credit" detail="Collections above outstanding booking charges"><span>{financialUnavailable ? "Unavailable" : formatINR(financialSummary.credit)}</span></SummaryTile></div>
        <p>{coreUnavailable ? "Pending completion count unavailable." : `${pendingCompletion ?? 0} past scheduled sessions need review. Sessions are never auto-completed.`}</p>
      </section>
      <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Outside Vanta and staff</h2><div className="dashboard-quick-actions"><Link href="/outside-vanta/new" className="cds--btn cds--btn--primary">New Outside Vanta</Link><Link href="/outside-vanta/staff-payments" className="cds--btn cds--btn--tertiary">Manage staff</Link><Link href="/outside-vanta/staff-payments" className="cds--btn cds--btn--tertiary">Record salary payment</Link></div></div>
        {phase4Unavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Staff and Outside Vanta data is unavailable" subtitle="The Phase 4 migration or owner read policies are not verified. No sample totals are shown." /> : null}
        <div className="summary-grid"><SummaryTile label="Upcoming Outside Vanta events" detail="Confirmed events from meal sessions">{phase4Unavailable ? "Unavailable" : String(upcomingOutsideIds.size)}</SummaryTile><SummaryTile label="Today's assigned workers" detail="Active daily assignments">{phase4Unavailable ? "Unavailable" : String(todayStaff.length)}</SummaryTile><SummaryTile label="Incurred staff wages" detail="Recorded wage expenses">{phase4Unavailable ? "Unavailable" : formatINR(wageTotals.incurred)}</SummaryTile><SummaryTile label="Pending salary payments" detail="Outstanding incurred wages">{phase4Unavailable ? "Unavailable" : formatINR(wageTotals.pending)}</SummaryTile><SummaryTile label="Today's outstanding staff payments" detail="Due for today's worker assignments">{phase4Unavailable ? "Unavailable" : formatINR(todayStaffPending)}</SummaryTile></div>
        {!phase4Unavailable && todayStaff.length ? <ul>{todayStaff.map((staff) => <li key={staff.id}>{staff.worker_name} · {formatINR(staff.agreed_salary)} · {staff.assignment_status.replaceAll("_", " ")}</li>)}</ul> : null}
      </section>
    </div>
  </PageContainer>;
}
