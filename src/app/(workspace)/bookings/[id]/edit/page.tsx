import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { BookingForm } from "@/features/bookings/booking-form";
import { bookingDraftSchema, createBookingDefaults, createEmptySession, type BookingFormValues } from "@/features/bookings/booking-schema";
import { parseBusinessPolicyStatus, receivingAccountSchema, upiPaymentAccountSchema } from "@/features/settings/policy-types";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import type { StaffAssignmentDraft } from "@/features/staff/staff-schema";
import { requireOwner } from "@/lib/auth/owner";

type CustomerRow = { id: string; customer_code: string; full_name: string; mobile: string; alternate_mobile: string | null; address: string };

function istDateTime(value: string) {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

function emptyPaymentFields() {
  return {
    advanceAmount: "0.00",
    paymentMethod: "" as const,
    receivingAccountId: "",
    upiAccountId: "",
    paymentDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    paymentTime: new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }),
    paymentReference: "",
    paymentSenderName: "",
    transferMethod: "" as const,
    paymentProofPath: "",
    paymentNotes: "",
  };
}

export default async function EditBookingDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireOwner();
  const { data: firstBooking, error: bookingError } = await supabase.from("bookings").select("id, customer_id, function_type, default_venue, location_url, vehicle_charge, additional_charges, discount, pricing_snapshot, booking_status, notes, revision, draft_payload, customers(id, customer_code, full_name, mobile, alternate_mobile, address)").eq("id", id).maybeSingle();
  let booking = firstBooking;
  if (bookingError) {
    const fallback = await supabase.from("bookings").select("id, customer_id, function_type, default_venue, location_url, vehicle_charge, additional_charges, discount, pricing_snapshot, booking_status, notes, revision, customers(id, customer_code, full_name, mobile, alternate_mobile, address)").eq("id", id).maybeSingle();
    booking = fallback.data ? { ...fallback.data, draft_payload: null } : null;
  }
  if (!booking || booking.booking_status !== "draft") notFound();
  const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  const payload = bookingDraftSchema.safeParse(booking.draft_payload);
  const [{ data: customerOptionsData }, { data: rawStatus, error: statusError }, { data: rawPaymentAccounts, error: accountError }, readinessResult] = await Promise.all([
    supabase.rpc("search_customers", { p_query: "", p_limit: 100, p_offset: 0, p_sort: "name" }),
    supabase.rpc("get_business_policy_status"),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_phase4_readiness"),
  ]);
  const phase4Readiness = typeof readinessResult.data === "object" && readinessResult.data !== null ? readinessResult.data as Record<string, unknown> : null;
  const phase4SchemaAvailable = !readinessResult.error && phase4Readiness?.phase3_markers_present === true;
  const customerOptions = ((customerOptionsData ?? []) as CustomerRow[]).map((row) => ({
    id: row.id, customerCode: row.customer_code, fullName: row.full_name, mobile: row.mobile,
    alternateMobile: row.alternate_mobile, address: row.address,
  }));
  if (customer && !customerOptions.some((option) => option.id === customer.id)) customerOptions.unshift({
    id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile, address: customer.address,
  });
  const payloadCustomerId = payload.success ? payload.data.customerId : "";
  if (payloadCustomerId && !customerOptions.some((option) => option.id === payloadCustomerId)) {
    const { data: selected } = await supabase.from("customers").select("id, customer_code, full_name, mobile, alternate_mobile, address")
      .eq("id", payloadCustomerId).is("archived_at", null).maybeSingle();
    if (selected) customerOptions.unshift({
      id: selected.id, customerCode: selected.customer_code, fullName: selected.full_name, mobile: selected.mobile,
      alternateMobile: selected.alternate_mobile, address: selected.address,
    });
  }

  let initialValues: BookingFormValues;
  let initialCustomerId = booking.customer_id ?? "";
  if (payload.success) {
    initialValues = { ...createBookingDefaults(), ...payload.data, ...emptyPaymentFields() };
    initialCustomerId = payload.data.customerId;
    initialValues.sessions = payload.data.sessions.map((session) => ({ ...createEmptySession(), ...session }));
  } else {
    const { data: sessions } = await supabase.from("booking_sessions").select("id, session_code, meal_type, session_name, starts_at, ends_at, expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending").eq("booking_id", id).order("starts_at");
    const menuResults = await Promise.all((sessions ?? []).map((session) => supabase.from("booking_menu_items").select("dish_name, food_type, category, notes").eq("booking_session_id", session.id).order("display_order")));
    initialValues = {
      ...createBookingDefaults(),
      ...emptyPaymentFields(),
      customerId: booking.customer_id ?? "",
      customerName: customer?.full_name ?? "",
      mobileNumber: customer?.mobile ?? "",
      alternateMobile: customer?.alternate_mobile ?? "",
      customerAddress: customer?.address ?? "",
      defaultVenue: booking.default_venue,
      functionType: booking.function_type,
      locationUrl: booking.location_url,
      vehicleCharges: booking.vehicle_charge,
      additionalCharges: booking.additional_charges,
      discountType: booking.pricing_snapshot?.discount_type === "percentage" ? "percentage" : "fixed",
      discount: booking.discount,
      notes: booking.notes,
      sessions: (sessions ?? []).map((session, index) => {
        const start = istDateTime(session.starts_at);
        const end = istDateTime(session.ends_at);
        return {
          ...createEmptySession(),
          clientId: randomUUID(),
          sessionName: session.session_name,
          mealType: session.meal_type === "evening_snacks" ? "tea" : session.meal_type as BookingFormValues["sessions"][number]["mealType"],
          date: start.date,
          startTime: start.time,
          endTime: end.time,
          expectedPlates: session.expected_plates,
          billablePlates: session.billable_plates,
          servedPlates: session.served_plates,
          pricingMode: session.pricing_mode,
          plateRate: session.plate_rate ?? "",
          fixedFee: session.fixed_fee ?? "",
          menuPending: session.menu_pending,
          menuRows: (menuResults[index]?.data ?? []).map((item) => ({ item: item.dish_name, foodType: item.food_type, category: item.category, notes: item.notes })),
        };
      }),
    };
  }
  let initialStaffAssignments: StaffAssignmentDraft[] = [];
  let staffAssignmentsLoadError: string | null = null;
  if (phase4SchemaAvailable) {
    const [staffResult, staffLinksResult, sessionReferencesResult] = await Promise.all([
      supabase.from("booking_staff").select("id, worker_name, mobile_number, worker_role, work_date, agreed_salary, notes").eq("booking_id", id).order("work_date"),
      supabase.from("booking_staff_sessions").select("staff_assignment_id, booking_session_id").eq("booking_id", id),
      supabase.from("booking_sessions").select("id, session_code, client_reference, starts_at").eq("booking_id", id).order("starts_at"),
    ]);
    if (staffResult.error || staffLinksResult.error || sessionReferencesResult.error) {
      staffAssignmentsLoadError = "The owner session could not read the saved staff assignments and linked meal sessions.";
    } else {
      const sessionRefById = new Map<string, string>();
      const sessionRows = sessionReferencesResult.data ?? [];
      sessionRows.forEach((session, sessionIndex) => {
        const payloadIndex = Number(session.session_code.split("-S").at(-1)) - 1;
        const payloadReference = payload.success ? payload.data.sessions[payloadIndex]?.clientId : undefined;
        const clientReference = session.client_reference ?? payloadReference ?? initialValues.sessions[sessionIndex]?.clientId;
        if (clientReference) sessionRefById.set(session.id, clientReference);
      });
      initialStaffAssignments = (staffResult.data ?? []).map((assignment) => ({
        id: assignment.id,
        workerName: assignment.worker_name,
        mobileNumber: assignment.mobile_number ?? "",
        workerRole: assignment.worker_role,
        workDate: assignment.work_date,
        agreedSalary: String(assignment.agreed_salary),
        notes: assignment.notes,
        sessionClientIds: (staffLinksResult.data ?? []).filter((link) => link.staff_assignment_id === assignment.id)
          .map((link) => sessionRefById.get(link.booking_session_id)).filter((value): value is string => Boolean(value)),
      }));
      if (initialStaffAssignments.some((assignment) => assignment.sessionClientIds.length === 0)) {
        staffAssignmentsLoadError = "At least one saved worker assignment has a missing meal session link.";
        initialStaffAssignments = [];
      }
    }
  }
  const policyStatus = statusError ? null : parseBusinessPolicyStatus(rawStatus);
  const policy = policyStatus?.policy ?? null;
  const parsedPaymentAccounts = accountError ? null : paymentAccountListSchema.safeParse(rawPaymentAccounts);
  const accounts = (parsedPaymentAccounts?.success ? parsedPaymentAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const upiAccounts = (parsedPaymentAccounts?.success ? parsedPaymentAccounts.data.upi_accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = upiPaymentAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const policyLoadError = statusError ? "The hosted business-policy status check could not run. Use Settings → Business Policies to inspect migrations and verify the active version." : !policyStatus ? "The policy response could not be verified. Refresh policy status in Settings → Business Policies." : null;
  const accountLoadError = accountError ? "Payment accounts are not available. Open Settings → Payment Accounts to check the account migration." : null;
  return <BookingForm identityKey={user.id} customerOptions={customerOptions} initialCustomerId={initialCustomerId}
    requestId={randomUUID()} bookingId={booking.id} revision={booking.revision} initialValues={initialValues} policy={policy}
    policyStatus={policyStatus} policyLoadError={policyLoadError} accounts={accounts} upiAccounts={upiAccounts} accountLoadError={accountLoadError}
    initialStaffAssignments={initialStaffAssignments} staffAssignmentsLoadError={staffAssignmentsLoadError} />;
}
