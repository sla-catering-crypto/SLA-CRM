import { z } from "zod";
import Decimal from "decimal.js";

const moneyText = z.string().trim().regex(/^\d{1,14}(?:\.\d{1,2})?$/, "Enter an amount with up to two decimal places.");
const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.");
const timeText = z.string().regex(/^\d{2}:\d{2}$/, "Choose a valid time.");

export const expenseItemSchema = z.object({
  itemName: z.string().trim().min(1).max(160),
  quantity: z.string().regex(/^\d{1,11}(?:\.\d{1,3})?$/, "Use up to three decimal places."),
  unit: z.enum(["kg", "grams", "litre", "ml", "pieces", "packets", "bags", "boxes", "dozen", "cylinders", "other"]),
  unitPrice: moneyText,
  notes: z.string().max(500).default(""),
});

export const financeExpenseSchema = z.object({
  mode: z.enum(["quick", "detailed"]),
  purchaseDate: dateText,
  purchaseTime: timeText,
  supplierId: z.string().uuid().or(z.literal("")),
  supplierName: z.string().trim().max(160).default(""),
  supplierMobile: z.string().max(20).default(""),
  billNumber: z.string().max(120).default(""),
  categoryId: z.string().uuid().or(z.literal("")),
  category: z.string().min(2).max(80),
  description: z.string().trim().min(1).max(1000),
  items: z.array(expenseItemSchema).max(100),
  bookingId: z.string().uuid().or(z.literal("")),
  bookingSessionId: z.string().uuid().or(z.literal("")),
  classification: z.enum(["direct_session", "shared_booking", "general_operating", "asset_purchase", "unallocated"]),
  quickAmount: moneyText,
  discount: moneyText,
  additionalCharges: moneyText,
  deliveryCharges: moneyText,
  roundingAdjustment: z.string().regex(/^-?\d{1,14}(?:\.\d{1,2})?$/),
  totalAmount: moneyText,
  amountPaid: moneyText,
  paymentMethod: z.enum(["cash", "upi", "bank_transfer"]).or(z.literal("")),
  upiAccountId: z.string().uuid().or(z.literal("")),
  transferMethod: z.enum(["neft", "rtgs", "imps", "internal_bank_transfer", "other"]).or(z.literal("")),
  accountId: z.string().uuid().or(z.literal("")),
  paymentDate: dateText.or(z.literal("")),
  paymentTime: timeText.or(z.literal("")),
  paymentReference: z.string().max(120).default(""),
  dueDate: dateText.or(z.literal("")),
  billMissingReason: z.string().max(500).default(""),
  notes: z.string().max(2000).default(""),
}).superRefine((value, context) => {
  const paid = new Decimal(value.amountPaid || "0");
  if (value.mode === "detailed" && value.items.length === 0) context.addIssue({ code: "custom", path: ["items"], message: "Add at least one purchase item." });
  if (value.mode === "quick" && value.description.trim() === "") context.addIssue({ code: "custom", path: ["description"], message: "Describe this expense." });
  if (paid.gt(0) && (!value.accountId || !value.paymentMethod || !value.paymentDate || !value.paymentTime)) {
    context.addIssue({ code: "custom", path: ["amountPaid"], message: "Payment method, account, date and time are required when any amount is paid." });
  }
  if (paid.gt(0) && value.paymentMethod === "upi" && !value.upiAccountId) context.addIssue({ code: "custom", path: ["upiAccountId"], message: "Choose an active UPI account linked to this bank account." });
  if (paid.gt(0) && value.paymentMethod === "bank_transfer" && !value.transferMethod) context.addIssue({ code: "custom", path: ["transferMethod"], message: "Choose the bank transfer type." });
  if (paid.isZero() && (value.accountId || value.paymentMethod || value.paymentDate || value.paymentTime || value.upiAccountId || value.transferMethod)) {
    context.addIssue({ code: "custom", path: ["amountPaid"], message: "Leave payment details blank when nothing is paid." });
  }
  if (value.classification === "direct_session" && (!value.bookingId || !value.bookingSessionId)) context.addIssue({ code: "custom", path: ["bookingSessionId"], message: "Choose a booking and meal session for a direct session expense." });
  if (value.classification === "shared_booking" && !value.bookingId) context.addIssue({ code: "custom", path: ["bookingId"], message: "Choose a booking for a shared booking expense." });
});

export const supplierSchema = z.object({
  shopName: z.string().trim().min(1).max(160), contactPerson: z.string().max(120).default(""),
  mobileNumber: z.string().max(20).default(""), alternateMobile: z.string().max(20).default(""),
  address: z.string().max(1000).default(""), category: z.string().min(2).max(80), notes: z.string().max(2000).default(""),
});

export const supplierPaymentSchema = z.object({ expenseId: z.string().uuid(), amount: moneyText, accountId: z.string().uuid(),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer"]), transactionDate: dateText, transactionTime: timeText,
  upiAccountId: z.string().uuid().or(z.literal("")), transferMethod: z.enum(["neft", "rtgs", "imps", "internal_bank_transfer", "other"]).or(z.literal("")),
  reference: z.string().max(120).default(""), notes: z.string().max(1000).default("") })
  .superRefine((value, context) => {
    if (value.paymentMethod === "upi" && !value.upiAccountId) context.addIssue({ code: "custom", path: ["upiAccountId"], message: "Choose an active UPI account linked to this bank." });
    if (value.paymentMethod === "bank_transfer" && !value.transferMethod) context.addIssue({ code: "custom", path: ["transferMethod"], message: "Choose the bank transfer type." });
    if (value.paymentMethod === "cash" && (value.upiAccountId || value.transferMethod)) context.addIssue({ code: "custom", path: ["paymentMethod"], message: "Cash does not use UPI or transfer details." });
  });

export const ownerMovementSchema = z.object({ kind: z.enum(["contribution", "withdrawal"]), amount: moneyText,
  accountId: z.string().uuid(), paymentMethod: z.enum(["cash", "upi", "bank_transfer"]), transactionDate: dateText,
  transactionTime: timeText, upiAccountId: z.string().uuid().or(z.literal("")), transferMethod: z.enum(["neft", "rtgs", "imps", "internal_bank_transfer", "other"]).or(z.literal("")),
  reference: z.string().max(120).default(""), purpose: z.string().trim().min(3).max(500), notes: z.string().max(1000).default("") })
  .superRefine((value, context) => {
    if (value.paymentMethod === "upi" && !value.upiAccountId) context.addIssue({ code: "custom", path: ["upiAccountId"], message: "Choose an active UPI account linked to this bank." });
    if (value.paymentMethod === "bank_transfer" && !value.transferMethod) context.addIssue({ code: "custom", path: ["transferMethod"], message: "Choose the bank transfer type." });
    if (value.paymentMethod === "cash" && (value.upiAccountId || value.transferMethod)) context.addIssue({ code: "custom", path: ["paymentMethod"], message: "Cash does not use UPI or transfer details." });
  });

export const transferSchema = z.object({ sourceAccountId: z.string().uuid(), destinationAccountId: z.string().uuid(), amount: moneyText,
  transactionDate: dateText, transactionTime: timeText, reference: z.string().max(120).default(""), notes: z.string().max(1000).default("") })
  .refine((value) => value.sourceAccountId !== value.destinationAccountId, { path: ["destinationAccountId"], message: "Choose a different destination account." });

export const reconciliationSchema = z.object({ accountId: z.string().uuid(), asOfDate: dateText, actualBalance: moneyText,
  notes: z.string().max(1500).default("") });
