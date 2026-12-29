"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasPermission, requireOwner } from "@/lib/auth/owner";
import { salaryPaymentSchema } from "./staff-schema";

export type StaffActionResult = { ok: boolean; message: string; movementId?: string; transactionCode?: string; expenseId?: string };
const requestIdSchema = z.string().uuid();

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function confirmStaffWageIncurred(assignmentIdInput: unknown, reasonInput: unknown, requestIdInput: unknown): Promise<StaffActionResult> {
  const assignmentId = z.string().uuid().safeParse(assignmentIdInput);
  const reason = z.string().trim().min(3).max(1000).safeParse(reasonInput);
  const requestId = requestIdSchema.safeParse(requestIdInput);
  if (!assignmentId.success || !reason.success || !requestId.success) return { ok: false, message: "Enter the work confirmation reason and try again." };
  const args = { assignmentId: assignmentId.data, reason: reason.data };
  try {
    const { supabase } = await requireOwner();
    const { data, error } = await supabase.rpc("confirm_staff_wage_incurred", {
      p_assignment_id: assignmentId.data, p_work_confirmed: true, p_reason: reason.data,
      p_request_key: requestId.data, p_request_hash: digest(args),
    });
    if (error || !data?.expense_id) return { ok: false, message: error?.message.includes("Phase 4 financial posting is blocked") ? "Wage posting remains blocked until Phase 3.14 verification is complete." : "The wage obligation could not be confirmed. Review the event and hosted readiness status." };
    revalidatePath("/outside-vanta");
    revalidatePath(`/outside-vanta/${data.booking_id ?? ""}`);
    revalidatePath("/outside-vanta/[id]", "page");
    revalidatePath("/bookings/[id]", "page");
    revalidatePath("/");
    revalidatePath("/outside-vanta/staff-payments");
    return { ok: true, expenseId: data.expense_id, message: `Wage obligation confirmed at ₹${data.amount}.` };
  } catch {
    return { ok: false, message: "The wage obligation could not be confirmed. Check owner access and hosted migration status." };
  }
}

export async function recordStaffSalaryPayment(input: unknown, requestIdInput: unknown): Promise<StaffActionResult> {
  const parsed = salaryPaymentSchema.safeParse(input);
  const requestId = requestIdSchema.safeParse(requestIdInput);
  if (!parsed.success || !requestId.success) return { ok: false, message: parsed.success ? "The payment request expired. Review it and try again." : parsed.error.issues[0]?.message ?? "Check salary payment details." };
  try {
    const { supabase } = await requireOwner();
    const { data, error } = await supabase.rpc("record_staff_salary_payment", {
      p_assignment_id: parsed.data.assignmentId,
      p_amount: parsed.data.amount,
      p_payment_method: parsed.data.paymentMethod,
      p_account_id: parsed.data.accountId,
      p_transaction_date: parsed.data.transactionDate,
      p_transaction_time: parsed.data.transactionTime,
      p_reference: parsed.data.reference,
      p_transfer_method: parsed.data.transferMethod || null,
      p_recipient_upi_id: parsed.data.recipientUpiId,
      p_recipient_details: parsed.data.recipientDetails,
      p_proof_path: parsed.data.proofPath,
      p_notes: parsed.data.notes,
      p_request_key: requestId.data,
      p_request_hash: digest(parsed.data),
    });
    if (error || !data?.movement_id) return { ok: false, message: error?.message.includes("Phase 4 financial posting is blocked") ? "Salary payment is blocked until Phase 3.14 verification is complete." : error?.message.includes("exceeds the remaining wage balance") ? "This payment is higher than the remaining salary." : "Salary payment could not be recorded. Check the wage, account and hosted migration status." };
    revalidatePath("/");
    revalidatePath("/bookings/[id]", "page");
    revalidatePath("/outside-vanta/[id]", "page");
    revalidatePath("/outside-vanta");
    revalidatePath("/outside-vanta/staff-payments");
    return { ok: true, movementId: data.movement_id, transactionCode: data.transaction_code, message: `Salary payment recorded. Remaining salary: ₹${data.pending}.` };
  } catch {
    return { ok: false, message: "Salary payment could not be recorded. Check owner access and try again." };
  }
}

export async function reverseStaffSalaryPayment(movementIdInput: unknown, reasonInput: unknown, requestIdInput: unknown): Promise<StaffActionResult> {
  const movementId = z.string().uuid().safeParse(movementIdInput);
  const reason = z.string().trim().min(3).max(1000).safeParse(reasonInput);
  const requestId = requestIdSchema.safeParse(requestIdInput);
  if (!movementId.success || !reason.success || !requestId.success) return { ok: false, message: "Enter a reversal reason and try again." };
  try {
    const { supabase } = await requireOwner();
    if (!(await hasPermission(supabase, "financial.reverse"))) {
      return { ok: false, message: "Super Admin financial reversal permission is required." };
    }
    const { data, error } = await supabase.rpc("reverse_staff_salary_payment", {
      p_movement_id: movementId.data, p_reason: reason.data,
      p_request_key: requestId.data, p_request_hash: digest({ movementId: movementId.data, reason: reason.data }),
    });
    if (error || !data?.movement_id) return { ok: false, message: "Salary payment could not be reversed. Check its current status and try again." };
    revalidatePath("/outside-vanta/staff-payments");
    revalidatePath("/outside-vanta");
    revalidatePath("/bookings/[id]", "page");
    revalidatePath("/outside-vanta/[id]", "page");
    revalidatePath("/");
    return { ok: true, movementId: data.movement_id, message: "Salary payment reversed with a linked ledger movement." };
  } catch {
    return { ok: false, message: "Salary payment could not be reversed. Check owner access and try again." };
  }
}

export async function adjustStaffWage(assignmentIdInput: unknown, salaryInput: unknown, reasonInput: unknown, requestIdInput: unknown): Promise<StaffActionResult> {
  const assignmentId = z.string().uuid().safeParse(assignmentIdInput);
  const salary = z.string().trim().regex(/^\d{1,14}(?:\.\d{1,2})?$/).safeParse(salaryInput);
  const reason = z.string().trim().min(3).max(1000).safeParse(reasonInput);
  const requestId = requestIdSchema.safeParse(requestIdInput);
  if (!assignmentId.success || !salary.success || !reason.success || !requestId.success) return { ok: false, message: "Enter a valid adjustment amount and reason." };
  try {
    const { supabase } = await requireOwner();
    const { data, error } = await supabase.rpc("adjust_staff_wage", {
      p_assignment_id: assignmentId.data, p_new_salary: salary.data, p_reason: reason.data,
      p_request_key: requestId.data, p_request_hash: digest({ assignmentId: assignmentId.data, salary: salary.data, reason: reason.data }),
    });
    if (error || !data?.assignment_id) return { ok: false, message: "The wage could not be adjusted. Reverse any excess payment first and check hosted readiness." };
    revalidatePath("/outside-vanta");
    revalidatePath("/outside-vanta/staff-payments");
    revalidatePath("/bookings/[id]", "page");
    revalidatePath("/outside-vanta/[id]", "page");
    revalidatePath("/");
    return { ok: true, expenseId: data.expense_id, message: "Wage and incurred expense were adjusted with an audit reason." };
  } catch {
    return { ok: false, message: "The wage could not be adjusted. Check owner access and try again." };
  }
}
