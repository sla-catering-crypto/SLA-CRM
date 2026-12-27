import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { BookingForm } from "@/features/bookings/booking-form";
import type { BookingFormValues } from "@/features/bookings/booking-schema";
import type { StaffAssignmentDraft } from "@/features/staff/staff-schema";
import { parseBusinessPolicyStatus, receivingAccountSchema, upiPaymentAccountSchema } from "@/features/settings/policy-types";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";

function istDate(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  return `${parts.find((part) => part.type === "year")?.value ?? ""}-${parts.find((part) => part.type === "month")?.value ?? ""}-${parts.find((part) => part.type === "day")?.value ?? ""}`;
}
function istTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

export default async function EditOutsideVantaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, supabase } = await requireOwner();
  const [{ data: booking }, policyResult, accountResult, readinessResult, customerResult] = await Promise.all([
    supabase.from("bookings").select("id, booking_code, customer_id, booking_type, function_type, default_venue, location_url, vehicle_charge, additional_charges, discount, pricing_snapshot, notes, revision, booking_status, customers(id, customer_code, full_name, mobile, alternate_mobile, address)").eq("id", id).maybeSingle(),
    supabase.rpc("get_business_policy_status"),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_phase4_readiness"),
    supabase.rpc("search_customers", { p_query: "", p_limit: 100, p_offset: 0, p_sort: "name" }),
  ]);
  if (!booking || booking.booking_type !== "outside_vanta") notFound();
  if (booking.booking_status !== "draft") redirect(`/outside-vanta/${id}`);
  const [{ data: optionalFields }, { data: sessions }, { data: staffRows }, { data: staffLinks }] = await Promise.all([
    supabase.from("bookings").select("cooking_location, ingredients_supplied_by, special_instructions").eq("id", id).maybeSingle(),
    supabase.from("booking_sessions").select("id, client_reference, meal_type, session_name, starts_at, ends_at, expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending").eq("booking_id", id).order("starts_at"),
    supabase.from("booking_staff").select("id, worker_name, mobile_number, worker_role, work_date, agreed_salary, notes").eq("booking_id", id).order("work_date"),
    supabase.from("booking_staff_sessions").select("staff_assignment_id, booking_session_id").eq("booking_id", id),
  ]);
  const sessionIds = (sessions ?? []).map((session) => session.id);
  const { data: menuRows } = sessionIds.length ? await supabase.from("booking_menu_items").select("booking_session_id, dish_name, food_type, category, notes").in("booking_session_id", sessionIds).order("display_order") : { data: [] };
  const customers = ((customerResult.data ?? []) as Array<{ id: string; customer_code: string; full_name: string; mobile: string; alternate_mobile: string | null; address: string }>).map((customer) => ({
    id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile, address: customer.address,
  }));
  const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  if (customer && !customers.some((item) => item.id === customer.id)) customers.unshift({
    id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile, address: customer.address,
  });
  const sessionClientIds = new Map((sessions ?? []).map((session) => [session.id, session.client_reference ?? randomUUID()]));
  const initialStaffAssignments: StaffAssignmentDraft[] = (staffRows ?? []).map((assignment) => ({
    id: assignment.id, workerName: assignment.worker_name, mobileNumber: assignment.mobile_number ?? "",
    workerRole: assignment.worker_role, workDate: assignment.work_date, agreedSalary: String(assignment.agreed_salary), notes: assignment.notes,
    sessionClientIds: (staffLinks ?? []).filter((link) => link.staff_assignment_id === assignment.id)
      .map((link) => sessionClientIds.get(link.booking_session_id)).filter((value): value is string => Boolean(value)),
  }));
  const initialValues: BookingFormValues = {
    bookingType: "outside_vanta", customerId: booking.customer_id, customerName: customer?.full_name ?? "",
    mobileNumber: customer?.mobile ?? "", alternateMobile: customer?.alternate_mobile ?? "", customerAddress: customer?.address ?? "",
    functionType: booking.function_type, defaultVenue: booking.default_venue,
    cookingLocation: optionalFields?.cooking_location ?? "", ingredientsSuppliedBy: optionalFields?.ingredients_supplied_by ?? "customer",
    specialInstructions: optionalFields?.special_instructions ?? "", locationUrl: booking.location_url,
    vehicleCharges: String(booking.vehicle_charge), additionalCharges: String(booking.additional_charges),
    discountType: booking.pricing_snapshot?.discount_type === "percentage" ? "percentage" : "fixed", discount: String(booking.discount),
    advanceAmount: "0.00", paymentMethod: "", receivingAccountId: "", upiAccountId: "",
    paymentDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    paymentTime: new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }),
    paymentReference: "", paymentSenderName: "", transferMethod: "", paymentProofPath: "", paymentNotes: "", notes: booking.notes,
    sessions: (sessions ?? []).map((session) => ({
      clientId: sessionClientIds.get(session.id) ?? randomUUID(), sessionName: session.session_name,
      mealType: session.meal_type === "evening_snacks" ? "tea" : session.meal_type,
      date: istDate(session.starts_at), startTime: istTime(session.starts_at), endTime: istTime(session.ends_at),
      expectedPlates: session.expected_plates, billablePlates: session.billable_plates, servedPlates: session.served_plates,
      pricingMode: session.pricing_mode, plateRate: session.plate_rate === null ? "" : String(session.plate_rate),
      fixedFee: session.fixed_fee === null ? "" : String(session.fixed_fee), menuPending: session.menu_pending,
      menuRows: (menuRows ?? []).filter((menu) => menu.booking_session_id === session.id).map((menu) => ({ item: menu.dish_name, foodType: menu.food_type, category: menu.category, notes: menu.notes })),
    })),
  };
  const status = policyResult.error ? null : parseBusinessPolicyStatus(policyResult.data);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = (parsedAccounts?.success ? parsedAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => { const parsed = receivingAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : []; });
  const upiAccounts = (parsedAccounts?.success ? parsedAccounts.data.upi_accounts : []).filter((account) => account.active).flatMap((account) => { const parsed = upiPaymentAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : []; });
  const readiness = typeof readinessResult.data === "object" && readinessResult.data !== null ? readinessResult.data as Record<string, unknown> : null;
  return <BookingForm
    identityKey={user.id} customerOptions={customers} requestId={randomUUID()} bookingId={booking.id} revision={booking.revision}
    bookingType="outside_vanta" phase4PostingReady={readiness?.transactions_available === true} initialValues={initialValues} initialStaffAssignments={initialStaffAssignments}
    policy={status?.verification_status === "verified" ? status.policy : null} policyStatus={status}
    policyLoadError={policyResult.error ? "Policy verification is unavailable. Check the Phase 3 hosted migration repair." : status ? null : "Policy status could not be verified."}
    accounts={accounts} upiAccounts={upiAccounts}
    accountLoadError={accountResult.error || !parsedAccounts?.success ? "Payment accounts are unavailable. Check hosted account setup." : null}
  />;
}
