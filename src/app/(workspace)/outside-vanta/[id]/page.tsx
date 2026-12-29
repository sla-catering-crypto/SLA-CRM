import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { InlineNotification, Tag } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { PageLinkButton } from "@/components/page-link-button";
import { RecordPaymentDialog } from "@/features/bookings/record-payment-dialog";
import { CancellationDialog, CompleteSessionButton } from "@/features/bookings/booking-lifecycle-actions";
import { AdjustStaffWageDialog, ConfirmWageIncurredButton, StaffPaymentDialog, StaffPaymentHistory } from "@/features/staff/staff-payment-dialog";
import { EventFinancialSummary } from "@/features/outside-vanta/event-financial-summary";
import { DocumentActionButton } from "@/features/documents/document-actions";
import { parseBusinessPolicyStatus, receivingAccountSchema, upiPaymentAccountSchema } from "@/features/settings/policy-types";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR, formatTime } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";
import { calculateBookingAmounts, calculateCustomerBalance, calculateNetCollections } from "@/lib/money/booking";
import { calculateWageBalances, summarizeWages } from "@/lib/money/staff-wages";

export default async function OutsideVantaDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ confirmed?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, user } = await requireOwner();
  const [{ data: booking }, { data: rawPolicy, error: policyError }, { data: rawAccounts, error: accountsError }, readinessResult] = await Promise.all([
    supabase.from("bookings").select("id, booking_code, customer_id, booking_type, function_type, default_venue, location_url, vehicle_charge, additional_charges, discount, pricing_snapshot, booking_status, notes, revision, customers(id, full_name, mobile, normalized_mobile, address)").eq("id", id).maybeSingle(),
    supabase.rpc("get_business_policy_status"),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_phase4_readiness"),
  ]);
  if (!booking || booking.booking_type !== "outside_vanta") notFound();
  const [{ data: optionalFields }, { data: sessions }, { data: payments }, { data: staff, error: staffError }, { data: expenses, error: expenseError }, { data: staffLinks, error: staffLinksError }] = await Promise.all([
    supabase.from("bookings").select("cooking_location, ingredients_supplied_by, special_instructions").eq("id", id).maybeSingle(),
    supabase.from("booking_sessions").select("id, session_code, meal_type, session_name, starts_at, ends_at, expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending, session_status, revision").eq("booking_id", id).order("starts_at"),
    supabase.from("money_movements").select("id, transaction_code, movement_type, amount, payment_method, transaction_date, reference_number, original_transaction_id, created_at").eq("booking_id", id).order("transaction_date", { ascending: false }),
    supabase.from("booking_staff").select("id, worker_name, mobile_number, worker_role, work_date, agreed_salary, notes, assignment_status, revision").eq("booking_id", id).order("work_date"),
    supabase.from("expenses").select("id, source_id, amount, incurred_date, status").eq("booking_id", id).eq("source_type", "booking_staff"),
    supabase.from("booking_staff_sessions").select("staff_assignment_id, booking_session_id").eq("booking_id", id),
  ]);
  const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  const eventSessions = sessions ?? [];
  const discountType = booking.pricing_snapshot?.discount_type === "percentage" ? "percentage" : "fixed";
  const amounts = calculateBookingAmounts({
    sessions: eventSessions.map((session) => ({ id: session.id, pricingMode: session.pricing_mode, billablePlates: session.billable_plates, plateRate: session.plate_rate ?? undefined, fixedFee: session.fixed_fee ?? undefined })),
    vehicleCharge: booking.vehicle_charge, additionalCharges: booking.additional_charges, discount: booking.discount, discountType,
  });
  const savedTotal = booking.pricing_snapshot?.grand_total_pre_tax;
  const grandTotal = typeof savedTotal === "string" || typeof savedTotal === "number" ? String(savedTotal) : amounts.grandTotal;
  const eventPayments = payments ?? [];
  const netCollected = calculateNetCollections(eventPayments.map((movement) => ({ id: movement.id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id })));
  const customerBalance = calculateCustomerBalance(grandTotal, netCollected);
  const policyStatus = policyError ? null : parseBusinessPolicyStatus(rawPolicy);
  const policy = policyStatus?.verification_status === "verified" ? policyStatus.policy : null;
  const parsedAccounts = accountsError ? null : paymentAccountListSchema.safeParse(rawAccounts);
  const accounts = (parsedAccounts?.success ? parsedAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : [];
  });
  const upiAccounts = (parsedAccounts?.success ? parsedAccounts.data.upi_accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = upiPaymentAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : [];
  });
  const readiness = typeof readinessResult.data === "object" && readinessResult.data !== null ? readinessResult.data as Record<string, unknown> : null;
  const phase4Ready = readiness?.transactions_available === true;
  const staffRows = staff ?? [];
  const expenseRows = expenses ?? [];
  const { data: salaryMovements, error: salaryMovementError } = staffRows.length && expenseRows.length
    ? await supabase.from("money_movements").select("id, transaction_code, movement_type, amount, expense_id, original_transaction_id, transaction_date, payment_method")
      .in("movement_type", ["staff_salary_payment", "reversal"]).not("expense_id", "is", null).in("expense_id", expenseRows.map((expense) => expense.id))
    : { data: [], error: null };
  const salaryRows = salaryMovements ?? [];
  const expenseById = new Map(expenseRows.map((expense) => [expense.id, expense]));
  const wageBalances = calculateWageBalances(staffRows.map((assignment) => ({
    id: assignment.id, agreedSalary: assignment.agreed_salary,
    incurred: assignment.assignment_status === "work_confirmed" && expenseRows.some((expense) => expense.source_id === assignment.id && expense.status === "incurred"),
  })), salaryRows.flatMap((movement) => {
    const expense = movement.expense_id ? expenseById.get(movement.expense_id) : undefined;
    return expense ? [{ id: movement.id, assignmentId: expense.source_id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id }] : [];
  }));
  const wageById = new Map(wageBalances.map((item) => [item.assignmentId, item]));
  const wageSummary = summarizeWages(wageBalances);
  const reversedSalaryIds = new Set(salaryRows.filter((movement) => movement.movement_type === "reversal" && movement.original_transaction_id).map((movement) => movement.original_transaction_id));
  const staffMovementIds = new Set<string>(salaryRows.flatMap((movement) => [movement.id, movement.original_transaction_id].filter((value): value is string => Boolean(value))));
  const menuIds = eventSessions.map((session) => session.id);
  const { data: menuRows } = menuIds.length ? await supabase.from("booking_menu_items").select("booking_session_id, dish_name, food_type").in("booking_session_id", menuIds).order("display_order") : { data: [] };
  const errorUnavailable = Boolean(staffError || expenseError || staffLinksError || salaryMovementError);
  const incurredStaff = wageSummary.incurred;
  const estimatedContribution = new Decimal(grandTotal).minus(wageSummary.agreed).toFixed(2);
  const paymentStatus = customerBalance.credit !== "0.00" ? "Credit" : customerBalance.outstanding === "0.00" && netCollected !== "0.00" ? "Paid" : netCollected === "0.00" ? "Unpaid" : "Partial";
  const completedCharges = calculateBookingAmounts({
    sessions: eventSessions.filter((session) => session.session_status === "completed").map((session) => ({ id: session.id, pricingMode: session.pricing_mode, billablePlates: session.billable_plates, plateRate: session.plate_rate ?? undefined, fixedFee: session.fixed_fee ?? undefined })),
    vehicleCharge: "0.00", additionalCharges: "0.00", discount: "0.00",
  }).foodSubtotal;
  return <PageContainer className="booking-page"><div className="booking-page__column">
    <PageHeader title={booking.booking_code} current="Outside Vanta details" description={`${booking.function_type} · ${booking.default_venue}`} actions={<>
      {booking.booking_status === "draft" ? <PageLinkButton kind="tertiary" href={`/outside-vanta/${id}/edit`} label="Edit draft" /> : null}
      {booking.booking_status === "draft" ? <PageLinkButton kind="secondary" href={`/outside-vanta/${id}/edit`} label="Confirm event" /> : null}
      {customer && eventSessions.length ? <DocumentActionButton documentType="quotation" bookingId={id} customerPhone={customer.mobile} values={{ customerName: customer.full_name, bookingCode: booking.booking_code, eventDate: eventSessions.length > 1 ? `${formatDate(eventSessions[0].starts_at)} – ${formatDate(eventSessions[eventSessions.length - 1].starts_at)}` : formatDate(eventSessions[0].starts_at), venue: booking.default_venue, grandTotal: formatINR(grandTotal), advance: formatINR(netCollected), outstanding: formatINR(customerBalance.outstanding) }} /> : null}
      {customer && ["confirmed", "in_progress", "completed"].includes(booking.booking_status) ? <DocumentActionButton documentType="confirmation" bookingId={id} customerPhone={customer.mobile} values={{ customerName: customer.full_name, bookingCode: booking.booking_code, eventDate: eventSessions.length > 1 ? `${formatDate(eventSessions[0].starts_at)} – ${formatDate(eventSessions[eventSessions.length - 1].starts_at)}` : eventSessions[0] ? formatDate(eventSessions[0].starts_at) : "See session schedule", venue: booking.default_venue, grandTotal: formatINR(grandTotal), advance: formatINR(netCollected), outstanding: formatINR(customerBalance.outstanding) }} /> : null}
      {phase4Ready && policy && ["confirmed", "in_progress", "completed"].includes(booking.booking_status) ? <RecordPaymentDialog bookingId={id} accounts={accounts} upiAccounts={upiAccounts} allowedMethods={policy.allowed_payment_methods} /> : null}
      {phase4Ready && policy && ["confirmed", "in_progress"].includes(booking.booking_status) ? <CancellationDialog bookingId={id} revision={booking.revision} netCollected={netCollected} completedSessionCharges={completedCharges} accounts={accounts} allowedMethods={policy.allowed_payment_methods} /> : null}
      <RecordActionsMenu entityType="outside_vanta" entityId={id} label="Outside Vanta event" viewHref={`/outside-vanta/${id}`} editHref={booking.booking_status === "draft" ? `/outside-vanta/${id}/edit` : undefined} archiveEligible={booking.booking_status === "completed" || booking.booking_status === "cancelled"} userEmail={user.email ?? undefined} />
    </>} />
    <Tag type={booking.booking_status === "completed" ? "green" : booking.booking_status === "cancelled" ? "red" : booking.booking_status === "draft" ? "warm-gray" : "blue"}>{booking.booking_status.replaceAll("_", " ")}</Tag>
    {query.confirmed ? <InlineNotification kind="success" lowContrast hideCloseButton title="Outside Vanta event confirmed" subtitle={`${booking.booking_code} is saved in the shared booking system.`} /> : null}
    {!phase4Ready ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Phase 4 financial posting is locked" subtitle="Phase 3.14 hosted checks and the Phase 4 posting gate must pass before wage expenses and payments can be posted." /> : null}
    {errorUnavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Staff financial data is unavailable" subtitle="The reviewed Phase 4 migration or owner read policies may be missing. Staff balances are not inferred." /> : null}
    <section className="form-section"><div className="form-section__heading"><h2>Customer and event</h2></div>
      <p>{customer ? <><Link href={`/customers/${customer.id}`}>{customer.full_name}</Link> · <a href={`tel:+91${customer.normalized_mobile}`}>{customer.mobile}</a></> : "Customer unavailable"}</p>
      <p>Venue: {booking.default_venue || "Not recorded"}</p>
      <p>Cooking location: {optionalFields?.cooking_location || "Not recorded"}</p>
      <p>Ingredients supplied by: {optionalFields?.ingredients_supplied_by?.toUpperCase() ?? "Not available"}</p>
      {booking.location_url ? <p><a href={booking.location_url} target="_blank" rel="noreferrer">Open event location</a></p> : null}
      {optionalFields?.special_instructions ? <p>Instructions: {optionalFields.special_instructions}</p> : null}
      {booking.notes ? <p>Notes: {booking.notes}</p> : null}
    </section>
    <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Meal sessions</h2></div>
      {eventSessions.length ? eventSessions.map((session) => <article className="booking-session" id={`session-${session.id}`} key={session.id}>
        <div className="booking-session__detail-heading"><h3>{session.session_name} · {session.meal_type.replaceAll("_", " ")}</h3><Tag type={session.session_status === "completed" ? "green" : session.session_status === "cancelled" ? "red" : "blue"}>{session.session_status}</Tag></div>
        <p>{formatDate(session.starts_at)} · {formatTime(session.starts_at)}–{formatTime(session.ends_at)} IST</p>
        <p>Expected {session.expected_plates} · Billable {session.billable_plates} · Served {session.served_plates}</p>
        <p>{session.pricing_mode === "per_plate" ? `${formatINR(String(session.plate_rate))} per plate` : `Fixed fee ${formatINR(String(session.fixed_fee))}`}</p>
        {phase4Ready && policy && ["confirmed", "in_progress"].includes(booking.booking_status) && session.session_status === "scheduled" ? <CompleteSessionButton bookingId={id} sessionId={session.id} revision={session.revision} sessionName={session.session_name} /> : null}
        <p>Menu{session.menu_pending ? " pending" : ""}</p>{(menuRows ?? []).filter((menu) => menu.booking_session_id === session.id).length ? <ul>{(menuRows ?? []).filter((menu) => menu.booking_session_id === session.id).map((menu, index) => <li key={`${session.id}-${index}`}>{menu.dish_name} · {menu.food_type.replaceAll("_", " ")}</li>)}</ul> : <p>No menu rows.</p>}
        <RecordActionsMenu entityType="meal_session" entityId={session.id} label="meal session" viewHref={`/outside-vanta/${id}`} archiveEligible={session.session_status === "completed" || session.session_status === "cancelled"} userEmail={user.email ?? undefined} />
      </article>) : <p>Meal session details are unavailable.</p>}
    </section>
    <section className="dashboard-section" id="staff"><div className="dashboard-section__heading"><h2>Daily staff</h2><Link href="/outside-vanta/staff-payments">Staff payment register</Link></div>
      {staffRows.length ? staffRows.map((assignment) => {
        const wage = wageById.get(assignment.id);
        const assignedSessionIds = (staffLinks ?? []).filter((staffLink) => staffLink.staff_assignment_id === assignment.id).map((staffLink) => staffLink.booking_session_id);
        const linkedSessions = eventSessions.filter((session) => assignedSessionIds.includes(session.id));
        const history = salaryRows.filter((movement) => {
          const expense = movement.expense_id ? expenseById.get(movement.expense_id) : undefined;
          return expense?.source_id === assignment.id;
        });
        return <article className="staff-assignment-row" key={assignment.id}>
          <div className="staff-assignment-row__heading"><h3>{assignment.worker_name} · {assignment.worker_role}</h3><Tag type={assignment.assignment_status === "work_confirmed" ? "green" : assignment.assignment_status === "cancelled" ? "red" : "warm-gray"}>{assignment.assignment_status.replaceAll("_", " ")}</Tag><RecordActionsMenu entityType="staff_assignment" entityId={assignment.id} label="staff assignment" viewHref={`/outside-vanta/${id}`} userEmail={user.email ?? undefined} /></div>
          <p>{formatDate(assignment.work_date)} · Agreed {formatINR(assignment.agreed_salary)} · Paid {formatINR(wage?.paid ?? "0.00")} · Pending {formatINR(wage?.pending ?? assignment.agreed_salary)}</p>
          {assignment.assignment_status === "planned" ? <ConfirmWageIncurredButton assignmentId={assignment.id} enabled={phase4Ready} /> : null}
          {assignment.assignment_status === "work_confirmed" ? <AdjustStaffWageDialog assignmentId={assignment.id} workerName={assignment.worker_name} currentSalary={assignment.agreed_salary} enabled={phase4Ready} /> : null}
          {assignment.assignment_status === "work_confirmed" && wage ? <StaffPaymentDialog target={{ assignmentId: assignment.id, workerName: assignment.worker_name, eventCode: booking.booking_code, agreedSalary: wage.agreed, paid: wage.paid, pending: wage.pending }} accounts={accounts} enabled={phase4Ready && !accountsError} /> : null}
          <StaffPaymentHistory rows={history.map((movement) => ({ id: movement.id, transactionCode: movement.transaction_code, date: formatDate(movement.transaction_date), amount: movement.amount, method: movement.payment_method, isReversal: movement.movement_type === "reversal", reversed: reversedSalaryIds.has(movement.id) }))} enabled={phase4Ready} />
          {linkedSessions.length ? <p>Assigned to {linkedSessions.map((session) => session.session_name).join(", ")}</p> : null}
        </article>;
      }) : staffError ? <p>Staff assignments are unavailable until the Phase 4 database migration is installed.</p> : <p>No daily staff assignments recorded.</p>}
    </section>
    <EventFinancialSummary customer={{ food: amounts.foodSubtotal, vehicle: amounts.vehicleCharge, additional: amounts.additionalCharges, discount: amounts.discount, total: grandTotal, received: netCollected, outstanding: customerBalance.outstanding }} staff={{ agreed: wageSummary.agreed, incurred: incurredStaff, paid: wageSummary.paid, pending: wageSummary.pending }} estimatedContribution={estimatedContribution} provisional />
    <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Customer payment history</h2><Tag type={paymentStatus === "Paid" ? "green" : paymentStatus === "Partial" ? "blue" : "warm-gray"}>{paymentStatus}</Tag></div>{eventPayments.some((movement) => !staffMovementIds.has(movement.id)) ? <ul>{eventPayments.filter((movement) => !staffMovementIds.has(movement.id)).map((movement) => <li key={movement.id}>{movement.transaction_code} · {formatDate(movement.transaction_date)} · {formatINR(movement.amount)} · {movement.payment_method.replaceAll("_", " ")} · {movement.movement_type.replaceAll("_", " ")}</li>)}</ul> : <p>No customer payments have been posted.</p>}</section>
    {customer && eventPayments.some((movement) => ["customer_advance", "customer_payment", "refund"].includes(movement.movement_type) && !staffMovementIds.has(movement.id)) ? <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Payment receipts</h2></div><ul>{eventPayments.filter((movement) => ["customer_advance", "customer_payment", "refund"].includes(movement.movement_type) && !staffMovementIds.has(movement.id)).map((movement) => <li key={`receipt-${movement.id}`}>{movement.transaction_code} · {formatDate(movement.transaction_date)} · <DocumentActionButton documentType="receipt" bookingId={id} transactionId={movement.id} customerPhone={customer.mobile} values={{ customerName: customer.full_name, bookingCode: booking.booking_code, eventDate: eventSessions[0] ? formatDate(eventSessions[0].starts_at) : "See session schedule", venue: booking.default_venue, grandTotal: formatINR(grandTotal), advance: formatINR(netCollected), outstanding: formatINR(customerBalance.outstanding), amount: formatINR(movement.amount) }} label={movement.movement_type === "refund" ? "Generate refund receipt" : "Generate receipt"} /></li>)}</ul></section> : null}
  </div></PageContainer>;
}
