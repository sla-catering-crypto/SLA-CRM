import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineNotification, Tag } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { PageLinkButton } from "@/components/page-link-button";
import { CancellationDialog, CompleteSessionButton, ReverseMovementDialog } from "@/features/bookings/booking-lifecycle-actions";
import { RecordPaymentDialog } from "@/features/bookings/record-payment-dialog";
import { AdjustStaffWageDialog, ConfirmWageIncurredButton, StaffPaymentDialog, StaffPaymentHistory } from "@/features/staff/staff-payment-dialog";
import { DocumentActionButton } from "@/features/documents/document-actions";
import { parseBusinessPolicyStatus, receivingAccountSchema, upiPaymentAccountSchema } from "@/features/settings/policy-types";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR, formatTime } from "@/lib/format/india";
import { calculateBookingAmounts, calculateCustomerBalance, calculateNetCollections } from "@/lib/money/booking";
import { calculateWageBalances, summarizeWages } from "@/lib/money/staff-wages";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export default async function BookingDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ confirmed?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, user } = await requireOwner();
  const [{ data: booking }, { data: rawPolicyStatus, error: policyError }, { data: rawPaymentAccounts, error: accountError }, phase4ReadinessResult] = await Promise.all([
    supabase.from("bookings").select("id, booking_code, customer_id, booking_type, function_type, default_venue, location_url, vehicle_charge, additional_charges, discount, pricing_snapshot, booking_status, notes, revision, customers(id, full_name, mobile, normalized_mobile, address)").eq("id", id).maybeSingle(),
    supabase.rpc("get_business_policy_status"),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_phase4_readiness"),
  ]);
  if (!booking) notFound();
  const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  const [{ data: sessions }, { data: history }, { data: payments }, { data: cancellationAdjustments }] = await Promise.all([
    supabase.from("booking_sessions").select("id, session_code, meal_type, session_name, starts_at, ends_at, venue_override, expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending, session_status, revision, tax_snapshot").eq("booking_id", id).order("starts_at"),
    supabase.from("booking_status_history").select("previous_status, new_status, reason, created_at").eq("booking_id", id).order("created_at", { ascending: false }),
    supabase.from("money_movements").select("id, transaction_code, movement_type, amount, payment_method, transaction_date, reference_number, original_transaction_id, created_at").eq("booking_id", id).order("transaction_date", { ascending: false }),
    supabase.from("booking_adjustments").select("amount, created_at").eq("booking_id", id).eq("adjustment_type", "cancellation").order("created_at", { ascending: false }).limit(1),
  ]);
  const displaySessions = booking.pricing_snapshot?.status === "incomplete_draft" ? [] : sessions ?? [];
  const sessionIds = displaySessions.map((session) => session.id);
  const { data: allMenu } = sessionIds.length ? await supabase.from("booking_menu_items").select("id, booking_session_id, dish_name, food_type, category, display_order").in("booking_session_id", sessionIds).order("display_order") : { data: [] };
  const discountType = booking.pricing_snapshot?.discount_type === "percentage" ? "percentage" : "fixed";
  const amounts = calculateBookingAmounts({
    sessions: displaySessions.map((session) => ({ id: session.id, pricingMode: session.pricing_mode, billablePlates: session.billable_plates, plateRate: session.plate_rate ?? undefined, fixedFee: session.fixed_fee ?? undefined })),
    vehicleCharge: booking.vehicle_charge, additionalCharges: booking.additional_charges, discount: booking.discount, discountType,
  });
  const savedTotal = booking.pricing_snapshot?.grand_total_pre_tax;
  const originalTotal = typeof savedTotal === "string" || typeof savedTotal === "number" ? String(savedTotal) : amounts.grandTotal;
  const cancellationTotal = cancellationAdjustments?.[0]?.amount;
  const grandTotal = booking.booking_status === "cancelled" && cancellationTotal !== undefined ? String(cancellationTotal) : originalTotal;
  const netCollected = calculateNetCollections((payments ?? []).map((payment) => ({
    id: payment.id,
    movementType: payment.movement_type,
    amount: payment.amount,
    originalTransactionId: payment.original_transaction_id,
  })));
  const balance = calculateCustomerBalance(grandTotal, netCollected);
  const policyStatus = policyError ? null : parseBusinessPolicyStatus(rawPolicyStatus);
  const policy = policyStatus?.verification_status === "verified" ? policyStatus.policy : null;
  const paymentAccounts = accountError ? null : paymentAccountListSchema.safeParse(rawPaymentAccounts);
  const accounts = (paymentAccounts?.success ? paymentAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const upiAccounts = (paymentAccounts?.success ? paymentAccounts.data.upi_accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = upiPaymentAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const completedSessions = displaySessions.filter((session) => session.session_status === "completed");
  const completedSessionCharges = calculateBookingAmounts({
    sessions: completedSessions.map((session) => ({ id: session.id, pricingMode: session.pricing_mode, billablePlates: session.billable_plates, plateRate: session.plate_rate ?? undefined, fixedFee: session.fixed_fee ?? undefined })),
    vehicleCharge: "0.00", additionalCharges: "0.00", discount: "0.00",
  }).foodSubtotal;
  const reversedTransactions = new Set((payments ?? []).filter((payment) => payment.movement_type === "reversal" && payment.original_transaction_id).map((payment) => payment.original_transaction_id));
  const paymentStatus = balance.credit !== "0.00" ? "Credit" : balance.outstanding === "0.00" && netCollected !== "0.00" ? "Paid" : netCollected === "0.00" ? "Unpaid" : "Partial";
  const phase4Readiness = typeof phase4ReadinessResult.data === "object" && phase4ReadinessResult.data !== null ? phase4ReadinessResult.data as Record<string, unknown> : null;
  const phase4SchemaAvailable = !phase4ReadinessResult.error && phase4Readiness?.phase3_markers_present === true;
  const phase4Ready = phase4Readiness?.transactions_available === true;
  const [staffResult, staffExpenseResult, staffLinksResult] = phase4SchemaAvailable ? await Promise.all([
    supabase.from("booking_staff").select("id, worker_name, worker_role, work_date, agreed_salary, assignment_status").eq("booking_id", id).order("work_date"),
    supabase.from("expenses").select("id, source_id, amount, status").eq("booking_id", id).eq("source_type", "booking_staff"),
    supabase.from("booking_staff_sessions").select("staff_assignment_id, booking_session_id").eq("booking_id", id),
  ]) : [null, null, null] as const;
  const staffRows = staffResult?.data ?? [];
  const staffExpenses = staffExpenseResult?.data ?? [];
  const staffExpenseById = new Map(staffExpenses.map((expense) => [expense.id, expense]));
  const { data: staffMovements, error: staffMovementError } = phase4SchemaAvailable && staffExpenses.length ? await supabase.from("money_movements")
    .select("id, transaction_code, movement_type, amount, expense_id, original_transaction_id, transaction_date, payment_method")
    .in("movement_type", ["staff_salary_payment", "reversal"]).in("expense_id", staffExpenses.map((expense) => expense.id)) : { data: [], error: null };
  const staffWages = calculateWageBalances(staffRows.map((assignment) => ({
    id: assignment.id, agreedSalary: assignment.agreed_salary,
    incurred: assignment.assignment_status === "work_confirmed" && staffExpenses.some((expense) => expense.source_id === assignment.id && expense.status === "incurred"),
  })), (staffMovements ?? []).flatMap((movement) => {
    const expense = movement.expense_id ? staffExpenseById.get(movement.expense_id) : undefined;
    return expense ? [{ id: movement.id, assignmentId: expense.source_id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id }] : [];
  }));
  const staffWageById = new Map(staffWages.map((wage) => [wage.assignmentId, wage]));
  const reversedStaffPayments = new Set((staffMovements ?? []).filter((movement) => movement.movement_type === "reversal" && movement.original_transaction_id).map((movement) => movement.original_transaction_id));
  const staffDataUnavailable = Boolean(staffResult?.error || staffExpenseResult?.error || staffLinksResult?.error || staffMovementError);
  const staffWageSummary = summarizeWages(staffWages);

  return <PageContainer className="booking-page"><div className="booking-page__column">
    <PageHeader title={booking.booking_code} current="Booking details" description={`${booking.function_type} · ${booking.default_venue}`} actions={<>
      {booking.booking_status === "draft" ? <PageLinkButton kind="tertiary" href={`/bookings/${booking.id}/edit`} label="Edit draft" /> : null}
      {booking.booking_status === "draft" ? <PageLinkButton kind="secondary" href={`/bookings/${booking.id}/edit`} label="Confirm booking" /> : null}
      {customer && displaySessions.length ? <DocumentActionButton documentType="quotation" bookingId={booking.id} customerPhone={customer.mobile} values={{ customerName: customer.full_name, bookingCode: booking.booking_code, eventDate: displaySessions.length > 1 ? `${formatDate(displaySessions[0].starts_at)} – ${formatDate(displaySessions[displaySessions.length - 1].starts_at)}` : formatDate(displaySessions[0].starts_at), venue: booking.default_venue, grandTotal: formatINR(grandTotal), advance: formatINR(netCollected), outstanding: formatINR(balance.outstanding) }} /> : null}
      {customer && ["confirmed", "in_progress", "completed"].includes(booking.booking_status) ? <DocumentActionButton documentType="confirmation" bookingId={booking.id} customerPhone={customer.mobile} values={{ customerName: customer.full_name, bookingCode: booking.booking_code, eventDate: displaySessions.length > 1 ? `${formatDate(displaySessions[0].starts_at)} – ${formatDate(displaySessions[displaySessions.length - 1].starts_at)}` : displaySessions[0] ? formatDate(displaySessions[0].starts_at) : "See session schedule", venue: booking.default_venue, grandTotal: formatINR(grandTotal), advance: formatINR(netCollected), outstanding: formatINR(balance.outstanding) }} /> : null}
      {policy && ["confirmed", "in_progress", "completed"].includes(booking.booking_status) ? <RecordPaymentDialog bookingId={booking.id} accounts={accounts} upiAccounts={upiAccounts} allowedMethods={policy.allowed_payment_methods} /> : null}
      {policy && ["confirmed", "in_progress"].includes(booking.booking_status) ? <CancellationDialog bookingId={booking.id} revision={booking.revision} netCollected={netCollected} completedSessionCharges={completedSessionCharges} accounts={accounts} allowedMethods={policy.allowed_payment_methods} /> : null}
      <RecordActionsMenu entityType="booking" entityId={booking.id} label="booking" viewHref={`/bookings/${booking.id}`} editHref={booking.booking_status === "draft" ? `/bookings/${booking.id}/edit` : undefined} archiveEligible={booking.booking_status === "completed" || booking.booking_status === "cancelled"} userEmail={user.email ?? undefined} />
    </>} />
    <Tag type={booking.booking_status === "completed" ? "green" : booking.booking_status === "cancelled" ? "red" : booking.booking_status === "draft" ? "warm-gray" : "blue"}>{booking.booking_status.replaceAll("_", " ")}</Tag>
    {!policy && booking.booking_status !== "draft" ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Business policy needs attention" subtitle={policyError ? "Policy status could not be checked. Open Settings → Business Policies." : policyStatus?.missing_configuration.join("; ") || "Verify the active business policy before posting payments."} /> : null}
    {query.confirmed === "1" && booking.booking_status === "confirmed" ? <InlineNotification kind="success" lowContrast hideCloseButton title="Booking confirmed" subtitle={`Booking ID ${booking.booking_code}. Amount received ${formatINR(netCollected)}; balance due ${formatINR(balance.outstanding)}.`} /> : null}

    {customer ? <section className="form-section"><div className="form-section__heading"><h2>Customer</h2></div>
      <p><Link href={`/customers/${customer.id}`}>{customer.full_name}</Link> · <a href={`tel:+91${customer.normalized_mobile}`}>{customer.mobile}</a></p>
      <p>{customer.address || "No address saved."}</p>
      {booking.location_url ? <p><a href={booking.location_url} target="_blank" rel="noreferrer">Open event location</a></p> : null}
    </section> : <section className="form-section"><div className="form-section__heading"><h2>Incomplete draft</h2></div><p>Customer and/or meal details are not complete yet. Continue editing to finish this draft.</p></section>}
    <section className="dashboard-section"><div className="dashboard-section__heading"><h2>Meal sessions</h2></div>
      {displaySessions.map((session) => <article className="booking-session" id={`session-${session.id}`} key={session.id}>
        <div className="booking-session__detail-heading"><h3>{session.session_name} <span>· {session.meal_type.replaceAll("_", " ")}</span></h3>{session.session_status === "completed" ? <Tag type="green">Completed</Tag> : session.session_status === "cancelled" ? <Tag type="red">Cancelled</Tag> : <Tag type="blue">Scheduled</Tag>}</div>
        <p>{formatDate(session.starts_at)} · {formatTime(session.starts_at)} – {formatTime(session.ends_at)} IST</p>
        <p>Expected {session.expected_plates} · Billable {session.billable_plates} · Served {session.served_plates}</p>
        <p>{session.pricing_mode === "per_plate" ? `${session.plate_rate} per plate` : `Fixed fee ${session.fixed_fee}`}</p>
        {policy && ["confirmed", "in_progress"].includes(booking.booking_status) && session.session_status === "scheduled" ? <CompleteSessionButton bookingId={booking.id} sessionId={session.id} revision={session.revision} sessionName={session.session_name} /> : null}
        <p>Menu{session.menu_pending ? " pending" : ""}:</p>
        {allMenu?.filter((item) => item.booking_session_id === session.id).length ? <ul>{allMenu?.filter((item) => item.booking_session_id === session.id).map((item) => <li key={item.id}>{item.dish_name} · {item.food_type.replaceAll("_", " ")}</li>)}</ul> : <p>No menu items recorded.</p>}
        <RecordActionsMenu entityType="meal_session" entityId={session.id} label="meal session" viewHref={`/bookings/${booking.id}`} archiveEligible={session.session_status === "completed" || session.session_status === "cancelled"} userEmail={user.email ?? undefined} />
      </article>)}
    </section>
    {phase4SchemaAvailable ? <section className="dashboard-section" id="staff"><div className="dashboard-section__heading"><h2>Daily staff and wages</h2><Link href="/outside-vanta/staff-payments">Staff payment register</Link></div>
      {!phase4Ready ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Wage posting is locked" subtitle="Phase 3.14 hosted acceptance and the Phase 4 posting gate are still pending. Saved staff data remains visible; expenses and settlements cannot be posted." /> : null}
      {staffDataUnavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Staff data could not be verified" subtitle="The staff rows, expense links or payment ledger could not be read. Balances are hidden until owner access and Phase 4 migration state are checked." /> : staffRows.length ? <>
        <p>Agreed wages {formatINR(staffWageSummary.agreed)} · Incurred wages {formatINR(staffWageSummary.incurred)} · Paid {formatINR(staffWageSummary.paid)} · Pending {formatINR(staffWageSummary.pending)}</p>
        {staffRows.map((assignment) => {
          const wage = staffWageById.get(assignment.id);
          const linkedSessionIds = (staffLinksResult?.data ?? []).filter((link) => link.staff_assignment_id === assignment.id).map((link) => link.booking_session_id);
          const history = (staffMovements ?? []).filter((movement) => staffExpenseById.get(movement.expense_id ?? "")?.source_id === assignment.id);
          return <article className="staff-assignment-row" key={assignment.id}>
            <div className="staff-assignment-row__heading"><h3>{assignment.worker_name} · {assignment.worker_role}</h3><Tag type={assignment.assignment_status === "work_confirmed" ? "green" : assignment.assignment_status === "cancelled" ? "red" : "warm-gray"}>{assignment.assignment_status.replaceAll("_", " ")}</Tag><RecordActionsMenu entityType="staff_assignment" entityId={assignment.id} label="staff assignment" viewHref={`/bookings/${booking.id}`} userEmail={user.email ?? undefined} /></div>
            <p>{formatDate(assignment.work_date)} · Agreed {formatINR(assignment.agreed_salary)} · Paid {formatINR(wage?.paid ?? "0.00")} · Pending {formatINR(wage?.pending ?? assignment.agreed_salary)}</p>
            {linkedSessionIds.length ? <p>Assigned to {displaySessions.filter((session) => linkedSessionIds.includes(session.id)).map((session) => session.session_name).join(", ")}</p> : null}
            {assignment.assignment_status === "planned" ? <ConfirmWageIncurredButton assignmentId={assignment.id} enabled={phase4Ready} /> : null}
            {assignment.assignment_status === "work_confirmed" ? <AdjustStaffWageDialog assignmentId={assignment.id} workerName={assignment.worker_name} currentSalary={assignment.agreed_salary} enabled={phase4Ready} /> : null}
            {assignment.assignment_status === "work_confirmed" && wage ? <StaffPaymentDialog target={{ assignmentId: assignment.id, workerName: assignment.worker_name, eventCode: booking.booking_code, agreedSalary: wage.agreed, paid: wage.paid, pending: wage.pending }} accounts={accounts} enabled={phase4Ready && !accountError} /> : null}
            <StaffPaymentHistory rows={history.map((movement) => ({ id: movement.id, transactionCode: movement.transaction_code, date: formatDate(movement.transaction_date), amount: movement.amount, method: movement.payment_method, isReversal: movement.movement_type === "reversal", reversed: reversedStaffPayments.has(movement.id) }))} enabled={phase4Ready} />
          </article>;
        })}
      </> : <p>No daily staff assignments are saved for this booking.</p>}
    </section> : null}
    <section className="booking-financial-summary"><div className="booking-financial-summary__heading"><h2>Financial summary</h2><Tag type={paymentStatus === "Paid" ? "green" : paymentStatus === "Credit" ? "purple" : paymentStatus === "Partial" ? "blue" : "warm-gray"}>{paymentStatus}</Tag></div>
      <dl><div><dt>Food subtotal</dt><dd>{formatINR(amounts.foodSubtotal)}</dd></div><div><dt>Vehicle charge</dt><dd>{formatINR(amounts.vehicleCharge)}</dd></div><div><dt>Additional charges</dt><dd>{formatINR(amounts.additionalCharges)}</dd></div><div><dt>Discount</dt><dd>−{formatINR(amounts.discount)}</dd></div>
        {booking.booking_status === "cancelled" ? <><div><dt>Original confirmed total</dt><dd>{formatINR(originalTotal)}</dd></div><div className="booking-financial-summary__total"><dt>Post-cancellation charge</dt><dd>{formatINR(grandTotal)}</dd></div></> : <div className="booking-financial-summary__total"><dt>Grand total</dt><dd>{formatINR(grandTotal)}</dd></div>}
        <div><dt>Net collected</dt><dd>{formatINR(netCollected)}</dd></div>
        {balance.credit !== "0.00" ? <div><dt>Customer credit</dt><dd>{formatINR(balance.credit)}</dd></div> : <div className="booking-financial-summary__balance"><dt>Outstanding</dt><dd>{formatINR(balance.outstanding)}</dd></div>}
      </dl>
      <p className="booking-financial-summary__tax">{policy ? "GST is not collected under the current business policy." : "Financial figures are based on the saved pre-tax snapshot."}</p>
    </section>
    <section className="dashboard-section" id="payments"><div className="dashboard-section__heading"><h2>Payment history</h2></div>{(payments ?? []).length ? <ul>{payments?.map((payment) => <li key={payment.id}>
      {payment.transaction_code} · {formatDate(payment.transaction_date)} · {formatINR(payment.amount)} · {payment.payment_method.replaceAll("_", " ")} · {payment.movement_type.replaceAll("_", " ")}
      {customer && ["customer_advance", "customer_payment", "refund"].includes(payment.movement_type) ? <> · <DocumentActionButton documentType="receipt" bookingId={booking.id} transactionId={payment.id} customerPhone={customer.mobile} values={{ customerName: customer.full_name, bookingCode: booking.booking_code, eventDate: displaySessions[0] ? formatDate(displaySessions[0].starts_at) : "See session schedule", venue: booking.default_venue, grandTotal: formatINR(grandTotal), advance: formatINR(netCollected), outstanding: formatINR(balance.outstanding), amount: formatINR(payment.amount) }} label={payment.movement_type === "refund" ? "Generate refund receipt" : "Generate receipt"} /></> : null}
      {policy && payment.movement_type !== "reversal" && !reversedTransactions.has(payment.id) ? <ReverseMovementDialog bookingId={booking.id} movementId={payment.id} transactionCode={payment.transaction_code} amount={payment.amount} /> : null}
    </li>)}</ul> : <p>No posted payments. A draft save never creates a payment transaction.</p>}</section>
    <section className="form-section"><div className="form-section__heading"><h2>Status history</h2></div>{(history ?? []).length ? <ol>{history?.map((item, index) => <li key={`${item.created_at}-${index}`}>{item.previous_status ?? "New"} → {item.new_status} · {formatDate(item.created_at)}{item.reason ? ` · ${item.reason}` : ""}</li>)}</ol> : <p>No status changes recorded.</p>}</section>
    {booking.booking_status === "completed" ? <p>Session completion is recorded. Earned revenue reporting still follows the documented session allocation policy gate.</p> : null}
  </div></PageContainer>;
}
