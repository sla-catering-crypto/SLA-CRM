import { z } from "zod";
import Decimal from "decimal.js";

const amount = z.string().trim().regex(/^\d{1,14}(?:\.\d{1,2})?$/, "Enter a non-negative amount with up to two decimal places.");

export const staffAssignmentSchema = z.object({
  id: z.string().uuid().optional(),
  workerName: z.string().trim().min(1).max(120),
  mobileNumber: z.string().trim().max(20),
  workerRole: z.string().trim().min(1).max(80),
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  agreedSalary: amount,
  notes: z.string().max(1000),
  sessionClientIds: z.array(z.string().uuid()).min(1).max(20),
}).superRefine((value, context) => {
  if (!new Decimal(value.agreedSalary).gt(0)) context.addIssue({ code: "custom", path: ["agreedSalary"], message: "Agreed daily salary must be greater than zero." });
  const mobileDigits = value.mobileNumber.replace(/\D/g, "");
  if (mobileDigits && !/^(?:91)?[6-9]\d{9}$/.test(mobileDigits)) {
    context.addIssue({ code: "custom", path: ["mobileNumber"], message: "Enter a valid 10-digit Indian mobile number." });
  }
  if (new Set(value.sessionClientIds).size !== value.sessionClientIds.length) {
    context.addIssue({ code: "custom", path: ["sessionClientIds"], message: "Choose each meal session only once." });
  }
});

export const staffAssignmentsSchema = z.array(staffAssignmentSchema).max(100).superRefine((assignments, context) => {
  const seen = new Map<string, number>();
  assignments.forEach((assignment, index) => {
    const mobileDigits = assignment.mobileNumber.replace(/\D/g, "");
    const normalizedMobile = mobileDigits.length === 12 && mobileDigits.startsWith("91") ? mobileDigits.slice(2) : mobileDigits;
    const identity = normalizedMobile || assignment.workerName.trim().toLocaleLowerCase("en-IN");
    if (!identity) return;
    const key = `${assignment.workDate}:${identity}`;
    if (seen.has(key)) context.addIssue({ code: "custom", path: [index, "workerName"], message: "This worker already has an assignment for the selected work date. Combine the meal-session links into one worker-day row." });
    else seen.set(key, index);
  });
});
export type StaffAssignmentDraft = z.infer<typeof staffAssignmentSchema>;

export const salaryPaymentSchema = z.object({
  assignmentId: z.string().uuid(),
  amount: amount,
  paymentMethod: z.enum(["cash", "upi", "bank_transfer"]),
  accountId: z.string().uuid(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  transactionTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reference: z.string().trim().max(120),
  transferMethod: z.enum(["", "neft", "rtgs", "imps", "internal_bank_transfer", "other"]),
  recipientUpiId: z.string().trim().max(255),
  recipientDetails: z.string().trim().max(500),
  proofPath: z.string().max(500),
  notes: z.string().max(1000),
}).superRefine((value, context) => {
  if (new Decimal(value.amount).lte(0)) context.addIssue({ code: "custom", path: ["amount"], message: "Payment must be greater than zero." });
  if (value.paymentMethod === "upi" && !value.reference) context.addIssue({ code: "custom", path: ["reference"], message: "Enter the UPI transaction reference." });
  if (value.paymentMethod === "bank_transfer" && (!value.reference || !value.transferMethod)) {
    context.addIssue({ code: "custom", path: ["reference"], message: "Enter the bank reference and transfer method." });
  }
});

export type SalaryPaymentInput = z.infer<typeof salaryPaymentSchema>;
