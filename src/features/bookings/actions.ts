"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasPermission, requireOwner } from "@/lib/auth/owner";
import { formatINR } from "@/lib/format/india";
import { calculateBookingAmounts } from "@/lib/money/booking";
import { staffAssignmentsSchema } from "@/features/staff/staff-schema";
import { bookingDraftSchema, bookingFormSchema, paymentDetailsSchema, type BookingFormValues } from "./booking-schema";

export type BookingDraftResult = { ok: boolean; message: string; bookingId?: string; bookingCode?: string; revision?: number; conflicts?: string[] };
export type BookingCustomerOption = { id: string; customerCode: string; fullName: string; mobile: string; alternateMobile: string | null; address: string };
export type BookingFinancialResult = { ok: boolean; message: string; bookingId?: string; bookingCode?: string; transactionCode?: string; draftRevision?: number };

const existingBookingSchema = z.object({ id: z.string().uuid(), revision: z.number().int().positive() }).optional();
const idempotencyKeySchema = z.string().uuid();

function safeDatabaseMessage(message: string, fallback: string): string {
  const known = [
    "booking changed or is no longer a draft", "customer name, reachable mobile and venue are required",
    "at least one meal session is required", "meal session pricing or menu is not valid under current policy",
    "booking overlaps a confirmed event; review and acknowledge the current schedule warning first",
    "percentage discount is disabled or invalid", "fixed discount is disabled", "discount exceeds the eligible subtotal",
    "advance does not meet current policy", "payment method, receiving account, date and time are required",
    "payment method must use its actual receiving account type", "payment method must use its actual active receiving account",
    "excess payment is not allowed by current policy",
    "Phase 4 financial posting is blocked until Phase 3.14 verification passes",
    "business policy must be installed and verified", "choose an active UPI ID linked to the selected receiving bank account",
    "enter the UPI transaction ID or UTR", "enter the bank transfer reference or UTR", "choose a bank transfer method",
    "duplicate transaction reference; check existing payments before confirming", "payment proof upload is unavailable or belongs to a different account",
    "booking is not payable", "payment details are invalid", "payment would create customer credit that is disabled",
    "session changed or is not scheduled", "booking cannot be completed", "booking changed or cannot be cancelled",
    "retained charge must preserve completed meal session charges", "refund method, paying account and date are required",
    "refund method must use its actual paying account type", "movement cannot be reversed", "movement was already reversed",
  ];
  return known.find((candidate) => message.includes(candidate)) ?? fallback;
}

export async function searchBookingCustomers(queryInput: unknown): Promise<{ ok: boolean; customers: BookingCustomerOption[] }> {
  const parsed = z.string().trim().max(120).safeParse(queryInput);
  if (!parsed.success) return { ok: false, customers: [] };
  const { supabase } = await requireOwner();
  try {
    const { data, error } = await supabase.rpc("search_customers", {
      p_query: parsed.data, p_limit: 25, p_offset: 0, p_sort: "name",
    });
    if (error) return { ok: false, customers: [] };
    const rows = (data ?? []) as Array<{
      id: string; customer_code: string; full_name: string; mobile: string;
      alternate_mobile: string | null; address: string;
    }>;
    return { ok: true, customers: rows.map((customer) => ({
      id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name,
      mobile: customer.mobile, alternateMobile: customer.alternate_mobile, address: customer.address,
    })) };
  } catch {
    return { ok: false, customers: [] };
  }
}

function istTimestamp(date: string, time: string, overnight: boolean) {
  const [year, month, day] = date.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day + (overnight ? 1 : 0)));
  const nextDate = `${utcDate.getUTCFullYear()}-${String(utcDate.getUTCMonth() + 1).padStart(2, "0")}-${String(utcDate.getUTCDate()).padStart(2, "0")}`;
  return `${nextDate}T${time}:00+05:30`;
}

function buildBookingPayload(values: BookingFormValues, existing?: { id: string; revision: number }) {
  const sessions = values.sessions.map((session) => {
    const overnight = session.endTime <= session.startTime;
    return {
      clientId: session.clientId,
      sessionName: session.sessionName,
      mealType: session.mealType === "tea" ? "evening_snacks" : session.mealType,
      startsAt: istTimestamp(session.date, session.startTime, false),
      endsAt: istTimestamp(session.date, session.endTime, overnight),
      expectedPlates: session.expectedPlates,
      billablePlates: session.billablePlates,
      servedPlates: session.servedPlates,
      pricingMode: session.pricingMode,
      plateRate: session.pricingMode === "per_plate" ? session.plateRate : null,
      fixedFee: session.pricingMode === "fixed_fee" ? session.fixedFee : null,
      menuPending: session.menuPending,
      menu: session.menuRows.map((row, index) => ({ dishName: row.item, foodType: row.foodType, category: row.category, notes: row.notes, displayOrder: index })),
    };
  });
  return {
    bookingId: existing?.id ?? null,
    revision: existing?.revision ?? null,
    customerId: values.customerId || null,
    customer: values.customerId ? null : {
      fullName: values.customerName, mobile: values.mobileNumber, alternateMobile: values.alternateMobile,
      address: values.customerAddress, notes: "",
    },
    booking: {
      bookingType: values.bookingType, functionType: values.functionType, defaultVenue: values.defaultVenue,
      cookingLocation: values.cookingLocation, ingredientsSuppliedBy: values.ingredientsSuppliedBy,
      specialInstructions: values.specialInstructions,
      locationUrl: values.locationUrl, vehicleCharge: values.vehicleCharges,
      additionalCharges: values.additionalCharges, discountType: values.discountType, discount: values.discount, notes: values.notes,
    },
    sessions,
  };
}

export async function saveBookingDraft(input: unknown, requestIdInput: unknown, existing?: { id: string; revision: number }, staffInput?: unknown, phase4Managed = false): Promise<BookingDraftResult> {
  const draftParsed = bookingDraftSchema.safeParse(input);
  const parsed = bookingFormSchema.safeParse(input);
  const requestId = z.string().uuid().safeParse(requestIdInput);
  const existingParsed = existingBookingSchema.safeParse(existing);
  if (!draftParsed.success || !requestId.success || !existingParsed.success) {
    return { ok: false, message: !draftParsed.success ? draftParsed.error.issues[0]?.message ?? "Check booking details." : "The save request expired. Reload the form and try again." };
  }
  if (!parsed.success) {
    try {
      const { supabase } = await requireOwner();
      const payload = draftParsed.data;
      const requestHash = createHash("sha256").update(JSON.stringify({ payload, existing: existingParsed.data ?? null })).digest("hex");
      const { data, error } = await supabase.rpc("save_incomplete_booking_draft", {
        p_payload: payload,
        p_booking_id: existingParsed.data?.id ?? null,
        p_expected_revision: existingParsed.data?.revision ?? null,
        p_request_key: requestId.data,
        p_request_hash: requestHash,
      });
      if (error || !data?.booking_id) return { ok: false, message: "Incomplete draft could not be saved. Check owner access and hosted migration status." };
      revalidatePath("/bookings");
      revalidatePath(`/bookings/${data.booking_id}`);
      return { ok: true, bookingId: data.booking_id, bookingCode: data.booking_code, revision: data.revision, message: "Incomplete draft saved. No payment or advance was recorded." };
    } catch {
      return { ok: false, message: "Incomplete draft could not be saved. Check owner access and hosted migration status." };
    }
  }
  const values = parsed.data;
  try {
    calculateBookingAmounts({
      sessions: values.sessions.map((session) => ({
        id: session.clientId,
        pricingMode: session.pricingMode,
        billablePlates: session.billablePlates,
        plateRate: session.plateRate,
        fixedFee: session.fixedFee,
      })),
      vehicleCharge: values.vehicleCharges,
      additionalCharges: values.additionalCharges,
      discount: values.discount,
      discountType: values.discountType,
    });
  } catch {
    return { ok: false, message: "Booking amounts are invalid. Review the session prices and shared charges." };
  }

  const payload = buildBookingPayload(values, existingParsed.data);
  const staffParsed = staffAssignmentsSchema.safeParse(staffInput ?? []);
  if (phase4Managed && !staffParsed.success) return { ok: false, message: staffParsed.error.issues[0]?.message ?? "Check staff assignments and their meal sessions." };
  const requestHash = createHash("sha256").update(JSON.stringify(phase4Managed ? { payload, staffAssignments: staffParsed.data } : payload)).digest("hex");
  const { supabase } = await requireOwner();
  const { data, error } = phase4Managed
    ? await supabase.rpc("save_booking_with_staff_draft", {
      p_payload: payload, p_staff_assignments: staffParsed.data,
      p_request_key: requestId.data, p_request_hash: requestHash,
    })
    : await supabase.rpc("save_booking_draft", {
      p_payload: payload, p_request_key: requestId.data, p_request_hash: requestHash,
    });
  if (error || !data?.booking_id) {
    return { ok: false, message: "Draft could not be saved. Check owner access, migration status and booking details, then retry." };
  }
  const conflictItems = z.array(z.object({ booking_code: z.string(), session_code: z.string(), session_name: z.string() })).safeParse(data.conflicts ?? []);
  const conflicts = conflictItems.success ? conflictItems.data.map((item) => `${item.booking_code} · ${item.session_name}`) : [];
  revalidatePath("/");
  revalidatePath("/customers");
  revalidatePath("/bookings");
  revalidatePath("/outside-vanta");
  revalidatePath(`/bookings/${data.booking_id}`);
  return { ok: true, bookingId: data.booking_id, bookingCode: data.booking_code, revision: data.revision, conflicts, message: conflicts.length ? `Draft saved with ${conflicts.length} overlap warning(s). No payment or financial posting was created.` : "Draft saved. No payment or financial posting was created." };
}

export async function acknowledgeBookingScheduleConflicts(bookingIdInput: unknown, reasonInput: unknown): Promise<{ ok: boolean; message: string }> {
  const bookingId = z.string().uuid().safeParse(bookingIdInput);
  const reason = z.string().trim().min(3).max(1000).safeParse(reasonInput);
  if (!bookingId.success || !reason.success) return { ok: false, message: "Enter a short reason for acknowledging the schedule overlap." };
  try {
    const { supabase } = await requireOwner();
    const { error } = await supabase.rpc("acknowledge_booking_schedule_conflicts", { p_booking_id: bookingId.data, p_reason: reason.data });
    if (error) return { ok: false, message: error.message.includes("no current schedule overlap") ? "The overlap has changed. Save the latest draft and review the current warning." : "Schedule overlap could not be acknowledged. Check the Phase 7 migration." };
    return { ok: true, message: "Current schedule overlap acknowledged. The booking may now be confirmed if its other validations pass." };
  } catch {
    return { ok: false, message: "Schedule overlap could not be acknowledged. Verify owner access and Phase 7 migration." };
  }
}

export async function confirmBooking(
  input: unknown,
  requestIdInput: unknown,
  existingInput?: { id: string; revision: number },
  staffInput?: unknown,
  phase4Managed = false,
): Promise<BookingFinancialResult> {
  const parsed = bookingFormSchema.safeParse(input);
  const requestId = idempotencyKeySchema.safeParse(requestIdInput);
  const existing = existingBookingSchema.safeParse(existingInput);
  if (!parsed.success || !requestId.success || !existing.success) return { ok: false, message: "Review the booking and payment details, then try again." };
  const values = parsed.data;
  const staffParsed = staffAssignmentsSchema.safeParse(staffInput ?? []);
  if (phase4Managed && !staffParsed.success) return { ok: false, message: staffParsed.error.issues[0]?.message ?? "Check staff assignments and their meal sessions." };
  const payload = buildBookingPayload(values, existing.data);
  try {
    calculateBookingAmounts({
      sessions: values.sessions.map((session) => ({
        id: session.clientId, pricingMode: session.pricingMode, billablePlates: session.billablePlates,
        plateRate: session.plateRate, fixedFee: session.fixedFee,
      })),
      vehicleCharge: values.vehicleCharges, additionalCharges: values.additionalCharges,
      discount: values.discount, discountType: values.discountType,
    });
  } catch {
    return { ok: false, message: "Booking amounts are invalid. Review the session prices and shared charges." };
  }
  try {
    const { supabase } = await requireOwner();
    const hasAdvance = !/^0+(?:\.0{1,2})?$/.test(values.advanceAmount);
    const paymentPayload = {
      booking: payload,
      advanceAmount: values.advanceAmount,
      paymentMethod: hasAdvance ? values.paymentMethod : null,
      accountId: hasAdvance ? values.receivingAccountId : null,
      upiAccountId: hasAdvance && values.paymentMethod === "upi" ? values.upiAccountId : null,
      paymentDate: hasAdvance ? values.paymentDate : null,
      paymentTime: hasAdvance ? values.paymentTime : null,
      reference: hasAdvance ? values.paymentReference : "",
      notes: hasAdvance ? values.paymentNotes : "",
      senderName: hasAdvance ? values.paymentSenderName : "",
      transferMethod: hasAdvance && values.paymentMethod === "bank_transfer" ? values.transferMethod : null,
      proofPath: hasAdvance ? values.paymentProofPath : "",
    };
    const requestHash = createHash("sha256").update(JSON.stringify(phase4Managed ? { paymentPayload, staffAssignments: staffParsed.data } : paymentPayload)).digest("hex");
    const confirmationArgs = {
      p_payload: payload,
      p_advance_amount: values.advanceAmount,
      p_payment_method: hasAdvance ? values.paymentMethod : null,
      p_account_id: hasAdvance ? values.receivingAccountId : null,
      p_payment_date: hasAdvance ? values.paymentDate : null,
      p_transaction_time: hasAdvance ? values.paymentTime : null,
      p_reference: hasAdvance ? values.paymentReference : "",
      p_notes: hasAdvance ? values.paymentNotes : "",
      p_sender_name: hasAdvance ? values.paymentSenderName : "",
      p_transfer_method: paymentPayload.transferMethod,
      p_upi_account_id: paymentPayload.upiAccountId,
      p_proof_path: paymentPayload.proofPath,
      p_request_key: requestId.data,
      p_request_hash: requestHash,
    };
    const { data, error } = phase4Managed
      ? await supabase.rpc("confirm_booking_with_staff_and_payment_details", {
        ...confirmationArgs, p_staff_assignments: staffParsed.data,
      })
      : await supabase.rpc("confirm_booking_with_payment_details", confirmationArgs);
    if (error || !data?.booking_id) return { ok: false, draftRevision: existing.data?.revision, message: safeDatabaseMessage(error?.message ?? "", "Booking confirmation could not be completed. Check policy status and account setup, then try again.") };
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/outside-vanta");
    revalidatePath("/customers");
    revalidatePath("/customers/[id]", "page");
    revalidatePath(`/bookings/${data.booking_id}`);
    if (data.customer_id) revalidatePath(`/customers/${data.customer_id}`);
    const received = hasAdvance ? values.advanceAmount : "0.00";
    const outstanding = data.outstanding === undefined ? "0.00" : String(data.outstanding);
    return {
      ok: true, bookingId: data.booking_id, bookingCode: data.booking_code,
      transactionCode: data.transaction_code ?? undefined,
      message: `Booking ${data.booking_code} confirmed. Received ${formatINR(received)}; balance due ${formatINR(outstanding)}.`,
    };
  } catch {
    return { ok: false, draftRevision: existing.data?.revision, message: "Booking confirmation could not be completed. Your form is still here. Check owner access and try again." };
  }
}

const paymentInputSchema = z.object({
  bookingId: z.string().uuid(),
  amount: z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/),
  method: z.enum(["cash", "upi", "bank_transfer"]),
  accountId: z.string().uuid(),
  upiAccountId: z.string().uuid().or(z.literal("")),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reference: z.string().trim().max(120),
  senderName: z.string().trim().max(120),
  transferMethod: z.enum(["", "neft", "rtgs", "imps", "internal_bank_transfer", "other"]),
  proofPath: z.string().max(500),
  notes: z.string().max(1000),
});

export async function recordBookingPayment(input: unknown, requestIdInput: unknown): Promise<BookingFinancialResult> {
  const parsed = paymentInputSchema.safeParse(input);
  const requestId = idempotencyKeySchema.safeParse(requestIdInput);
  if (!parsed.success || !requestId.success) return { ok: false, message: "Check the payment details and try again." };
  const detailCheck = paymentDetailsSchema.safeParse({
    kind: parsed.data.method, amount: parsed.data.amount, accountId: parsed.data.accountId,
    upiAccountId: parsed.data.upiAccountId, transferMethod: parsed.data.transferMethod,
    date: parsed.data.date, time: parsed.data.time, senderName: parsed.data.senderName,
    proofPath: parsed.data.proofPath, notes: parsed.data.notes, reference: parsed.data.reference,
  });
  if (!detailCheck.success) return { ok: false, message: detailCheck.error.issues[0]?.message ?? "Check the payment details and try again." };
  try {
    const { supabase } = await requireOwner();
    const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
    const { data, error } = await supabase.rpc("record_booking_payment_with_details", {
      p_booking_id: parsed.data.bookingId,
      p_amount: parsed.data.amount,
      p_payment_method: parsed.data.method,
      p_account_id: parsed.data.accountId,
      p_payment_date: parsed.data.date,
      p_transaction_time: parsed.data.time,
      p_reference: parsed.data.reference,
      p_notes: parsed.data.notes,
      p_sender_name: parsed.data.senderName,
      p_transfer_method: parsed.data.transferMethod || null,
      p_upi_account_id: parsed.data.upiAccountId || null,
      p_proof_path: parsed.data.proofPath,
      p_request_key: requestId.data,
      p_request_hash: requestHash,
    });
    if (error || !data?.transaction_code) return { ok: false, message: safeDatabaseMessage(error?.message ?? "", "Payment could not be recorded. Check policy and account setup, then try again.") };
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/customers/[id]", "page");
    revalidatePath(`/bookings/${parsed.data.bookingId}`);
    return { ok: true, bookingId: parsed.data.bookingId, transactionCode: data.transaction_code, message: "Payment recorded." };
  } catch {
    return { ok: false, message: "Payment could not be recorded. Check owner access and try again." };
  }
}

const cancellationInputSchema = z.object({
  bookingId: z.string().uuid(),
  revision: z.number().int().positive(),
  retainedCharge: z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/),
  cancellationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(1).max(1000),
  refundMethod: z.enum(["", "cash", "upi", "bank_transfer"]),
  refundAccountId: z.string().uuid().or(z.literal("")),
  refundDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reference: z.string().trim().max(120),
  notes: z.string().max(1000),
});

export async function cancelBooking(input: unknown, requestIdInput: unknown): Promise<BookingFinancialResult> {
  const parsed = cancellationInputSchema.safeParse(input);
  const requestId = idempotencyKeySchema.safeParse(requestIdInput);
  if (!parsed.success || !requestId.success) return { ok: false, message: "Check the cancellation and refund details." };
  try {
    const { supabase } = await requireOwner();
    const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
    const { data, error } = await supabase.rpc("cancel_booking", {
      p_booking_id: parsed.data.bookingId,
      p_expected_revision: parsed.data.revision,
      p_retained_charge: parsed.data.retainedCharge,
      p_cancellation_date: parsed.data.cancellationDate,
      p_reason: parsed.data.reason,
      p_refund_method: parsed.data.refundMethod || null,
      p_refund_account_id: parsed.data.refundAccountId || null,
      p_refund_date: parsed.data.refundDate,
      p_reference: parsed.data.reference,
      p_notes: parsed.data.notes,
      p_request_key: requestId.data,
      p_request_hash: requestHash,
    });
    if (error || !data?.booking_id) return { ok: false, message: safeDatabaseMessage(error?.message ?? "", "Cancellation could not be recorded. Check hosted policy and migration status.") };
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath(`/bookings/${parsed.data.bookingId}`);
    return { ok: true, bookingId: parsed.data.bookingId, transactionCode: data.refund_transaction_code ?? undefined, message: "Cancellation saved. Any refund due was recorded in the same transaction." };
  } catch {
    return { ok: false, message: "Cancellation could not be recorded. Check owner access and try again." };
  }
}

export async function completeBookingSession(input: unknown, requestIdInput: unknown): Promise<BookingFinancialResult> {
  const schema = z.object({ bookingId: z.string().uuid(), sessionId: z.string().uuid(), revision: z.number().int().positive() });
  const parsed = schema.safeParse(input);
  const requestId = idempotencyKeySchema.safeParse(requestIdInput);
  if (!parsed.success || !requestId.success) return { ok: false, message: "Session details are invalid." };
  try {
    const { supabase } = await requireOwner();
    const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
    const { error } = await supabase.rpc("complete_booking_session", {
      p_booking_id: parsed.data.bookingId,
      p_session_id: parsed.data.sessionId,
      p_expected_revision: parsed.data.revision,
      p_request_key: requestId.data,
      p_request_hash: requestHash,
    });
    if (error) return { ok: false, message: safeDatabaseMessage(error.message, "Session completion could not be recorded.") };
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath(`/bookings/${parsed.data.bookingId}`);
    return { ok: true, bookingId: parsed.data.bookingId, message: "Meal session marked complete." };
  } catch {
    return { ok: false, message: "Session completion could not be recorded. Check owner access and try again." };
  }
}

export async function reverseBookingMovement(input: unknown, requestIdInput: unknown): Promise<BookingFinancialResult> {
  const schema = z.object({ movementId: z.string().uuid(), bookingId: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(1).max(1000) });
  const parsed = schema.safeParse(input);
  const requestId = idempotencyKeySchema.safeParse(requestIdInput);
  if (!parsed.success || !requestId.success) return { ok: false, message: "Reversal date and reason are required." };
  try {
    const { supabase } = await requireOwner();
    if (!(await hasPermission(supabase, "financial.reverse"))) {
      return { ok: false, message: "Super Admin financial reversal permission is required." };
    }
    const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
    const { data, error } = await supabase.rpc("reverse_booking_movement", {
      p_movement_id: parsed.data.movementId,
      p_reversal_date: parsed.data.date,
      p_reason: parsed.data.reason,
      p_request_key: requestId.data,
      p_request_hash: requestHash,
    });
    if (error || !data?.reversal_transaction_code) return { ok: false, message: safeDatabaseMessage(error?.message ?? "", "Transaction reversal could not be recorded.") };
    revalidatePath("/");
    revalidatePath(`/bookings/${parsed.data.bookingId}`);
    return { ok: true, bookingId: parsed.data.bookingId, transactionCode: data.reversal_transaction_code, message: "Linked reversal recorded." };
  } catch {
    return { ok: false, message: "Transaction reversal could not be recorded. Check owner access and try again." };
  }
}
