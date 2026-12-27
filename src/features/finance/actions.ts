"use server";

import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { calculateExpenseTotals } from "@/lib/money/finance";
import { financeExpenseSchema, ownerMovementSchema, reconciliationSchema, supplierPaymentSchema, supplierSchema, transferSchema } from "./schema";

type ActionResult = { ok: boolean; message: string; id?: string; code?: string };
const requestId = () => crypto.randomUUID();
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const views = ["/finance", "/finance/expenses", "/finance/suppliers", "/finance/payments", "/finance/outstanding", "/finance/owner-transactions", "/finance/accounts", "/finance/transactions", "/finance/monthly-summary"];
const refreshFinance = () => views.forEach((path) => revalidatePath(path));

export async function saveSupplier(input: unknown): Promise<ActionResult> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Review supplier details." };
  const { supabase } = await requireOwner(); const key = requestId();
  const { data, error } = await supabase.rpc("save_supplier", { p_supplier: { shop_name: parsed.data.shopName, contact_person: parsed.data.contactPerson,
    mobile_number: parsed.data.mobileNumber, alternate_mobile: parsed.data.alternateMobile, address: parsed.data.address, category: parsed.data.category, notes: parsed.data.notes },
    p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.supplier_id) return { ok: false, message: error?.message?.includes("locked") ? "Supplier management is locked until hosted acceptance passes." : "Supplier could not be saved. Check hosted migration and owner access." };
  refreshFinance(); revalidatePath(`/finance/suppliers/${data.supplier_id}`);
  return { ok: true, id: String(data.supplier_id), code: String(data.supplier_code), message: "Supplier saved." };
}

export async function setSupplierActive(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ supplierId: z.string().uuid(), active: z.boolean(), reason: z.string().trim().min(3).max(500) }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a reason for the supplier status change." };
  const { supabase } = await requireOwner(); const key = requestId();
  const { data, error } = await supabase.rpc("set_supplier_active", { p_supplier_id: parsed.data.supplierId, p_active: parsed.data.active,
    p_reason: parsed.data.reason, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.supplier_id) return { ok: false, message: "Supplier status could not be updated. Verify owner access and database migration." };
  refreshFinance(); revalidatePath(`/finance/suppliers/${parsed.data.supplierId}`);
  return { ok: true, message: `Supplier marked ${parsed.data.active ? "active" : "inactive"}.` };
}

export async function saveFinanceExpense(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = financeExpenseSchema.safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "This expense request expired. Review the form and try again." : parsed.error.issues[0]?.message ?? "Review the expense details." };
  const value = parsed.data;
  let totals: ReturnType<typeof calculateExpenseTotals>;
  try {
    totals = calculateExpenseTotals({ items: value.mode === "detailed" ? value.items.map((item) => ({ quantity: item.quantity, unitPrice: item.unitPrice })) : [],
      quickAmount: value.quickAmount, discount: value.discount, additionalCharges: value.additionalCharges, deliveryCharges: value.deliveryCharges, roundingAdjustment: value.roundingAdjustment });
  } catch (error) { return { ok: false, message: error instanceof Error ? error.message : "Expense totals are invalid." }; }
  if (totals.total !== value.totalAmount) return { ok: false, message: "The bill total changed. Review the calculated amount and try again." };
  if (new Decimal(value.amountPaid).gt(new Decimal(value.totalAmount))) return { ok: false, message: "The payment cannot exceed the purchase total." };
  if (new Decimal(value.amountPaid).isZero() && value.billMissingReason.trim() === "") return { ok: false, message: "Attach a bill after saving or record why a bill is unavailable." };
  const { supabase } = await requireOwner();
  const id = requestKey.data;
  const expense = {
    supplier_id: value.supplierId || null, supplier_name: value.supplierName, supplier_mobile: value.supplierMobile,
    bill_number: value.billNumber, category_id: value.categoryId || null, category: value.category, description: value.description,
    purchase_date: value.purchaseDate, purchase_time: value.purchaseTime, incurred_date: value.purchaseDate,
    booking_id: value.bookingId || null, booking_session_id: value.bookingSessionId || null, classification: value.classification,
    quick_amount: value.quickAmount, bill_discount: totals.discount, additional_charges: totals.additionalCharges,
    delivery_charges: totals.deliveryCharges, rounding_adjustment: totals.roundingAdjustment, total_amount: totals.total,
    due_date: value.dueDate || null, bill_missing_reason: value.billMissingReason, notes: value.notes, attachment_paths: [],
  };
  const items = value.mode === "detailed" ? value.items.map((item, index) => ({ item_name: item.itemName, quantity: item.quantity, unit: item.unit, unit_price: item.unitPrice, notes: item.notes, display_order: index })) : [];
  const payment = new Decimal(value.amountPaid).gt(0) ? { amount: value.amountPaid, account_id: value.accountId, payment_method: value.paymentMethod,
    upi_account_id: value.upiAccountId || null, transfer_method: value.transferMethod || null,
    transaction_date: value.paymentDate, transaction_time: value.paymentTime, reference_number: value.paymentReference, notes: "Initial supplier settlement" } : null;
  const requestHash = digest({ expense, items, payment });
  const { data, error } = await supabase.rpc("save_finance_expense", { p_expense: expense, p_items: items, p_allocations: [], p_initial_payment: payment, p_request_key: id, p_request_hash: requestHash });
  if (error || !data?.expense_id) return { ok: false, message: error?.message?.includes("locked")
    ? "Expense posting is locked until hosted Phase 3.14 and Phase 4 acceptance pass. No expense was created."
    : "Expense could not be saved. Check the hosted Phase 5 migration and owner access." };
  refreshFinance();
  revalidatePath(`/finance/expenses/${data.expense_id}`);
  return { ok: true, id: String(data.expense_id), code: String(data.expense_code), message: "Expense saved. Add bill images from the expense detail page if needed." };
}

export async function registerExpenseAttachment(input: { expenseId: string; path: string; name: string; mime: string; size: number; sha256: string; replaces?: string }): Promise<ActionResult> {
  const parsed = z.object({ expenseId: z.string().uuid(), path: z.string().min(3).max(500), name: z.string().min(1).max(255), mime: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]), size: z.number().int().positive().max(10_485_760), sha256: z.string().regex(/^[a-f0-9]{64}$/), replaces: z.string().uuid().optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Attachment details are invalid." };
  const { supabase } = await requireOwner();
  const key = requestId();
  const { data, error } = await supabase.rpc("register_expense_attachment", { p_expense_id: parsed.data.expenseId, p_object_path: parsed.data.path,
    p_original_name: parsed.data.name, p_mime_type: parsed.data.mime, p_byte_size: parsed.data.size, p_sha256: parsed.data.sha256,
    p_replaces: parsed.data.replaces ?? null, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.attachment_id) return { ok: false, message: "The bill uploaded but was not attached to this expense. Retry attaching it from the expense page." };
  revalidatePath(`/finance/expenses/${parsed.data.expenseId}`); revalidatePath("/finance/bills"); refreshFinance();
  return { ok: true, id: String(data.attachment_id), message: "Bill attached privately." };
}

export async function recordSupplierPayment(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = supplierPaymentSchema.safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "This payment request expired." : parsed.error.issues[0]?.message ?? "Review the payment details." };
  const { supabase } = await requireOwner(); const key = requestKey.data;
  const { data, error } = await supabase.rpc("record_supplier_payment", { p_expense_id: parsed.data.expenseId, p_amount: parsed.data.amount,
    p_account_id: parsed.data.accountId, p_payment_method: parsed.data.paymentMethod, p_transaction_date: parsed.data.transactionDate,
    p_transaction_time: parsed.data.transactionTime, p_reference: parsed.data.reference, p_notes: parsed.data.notes,
    p_upi_account_id: parsed.data.upiAccountId || null, p_transfer_method: parsed.data.transferMethod || null, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.movement_id) return { ok: false, message: error?.message?.includes("locked") ? "Supplier settlements are locked until hosted acceptance passes." : "Supplier payment was not posted. Check account access and remaining due." };
  refreshFinance(); return { ok: true, id: String(data.movement_id), message: `Payment recorded. Remaining due: ₹${data.due}.` };
}

export async function adjustSupplierExpenseAmount(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = z.object({ expenseId: z.string().uuid(), newAmount: z.string().trim().regex(/^\d{1,14}(?:\.\d{1,2})?$/), reason: z.string().trim().min(3).max(1000) }).safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: "Enter a valid corrected amount, reason and request key." };
  const { supabase } = await requireOwner(); const key = requestKey.data;
  const { data, error } = await supabase.rpc("adjust_supplier_expense_amount", { p_expense_id: parsed.data.expenseId, p_new_amount: parsed.data.newAmount,
    p_reason: parsed.data.reason, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.expense_id) return { ok: false, message: error?.message?.includes("locked") ? "Expense corrections are locked until hosted acceptance passes." : "Expense correction was not recorded. The new amount cannot be below payments already settled." };
  refreshFinance(); revalidatePath(`/finance/expenses/${parsed.data.expenseId}`);
  return { ok: true, message: `Expense revised from ₹${data.old_amount} to ₹${data.new_amount}.` };
}

export async function recordOwnerMovement(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = ownerMovementSchema.safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "This owner request expired." : parsed.error.issues[0]?.message ?? "Review the owner transaction." };
  const { supabase } = await requireOwner(); const key = requestKey.data;
  const { data, error } = await supabase.rpc("record_owner_transaction", { p_kind: parsed.data.kind, p_amount: parsed.data.amount, p_account_id: parsed.data.accountId,
    p_payment_method: parsed.data.paymentMethod, p_transaction_date: parsed.data.transactionDate, p_transaction_time: parsed.data.transactionTime,
    p_reference: parsed.data.reference, p_purpose: parsed.data.purpose, p_notes: parsed.data.notes, p_upi_account_id: parsed.data.upiAccountId || null,
    p_transfer_method: parsed.data.transferMethod || null, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.movement_id) return { ok: false, message: error?.message?.includes("locked") ? "Owner movements are locked until hosted acceptance passes." : "Owner transaction was not posted. Check the account and current balance." };
  refreshFinance(); return { ok: true, id: String(data.movement_id), code: String(data.transaction_code), message: "Owner transaction recorded." };
}

export async function transferFunds(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = transferSchema.safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "This transfer request expired." : parsed.error.issues[0]?.message ?? "Review the transfer details." };
  const { supabase } = await requireOwner(); const key = requestKey.data;
  const { data, error } = await supabase.rpc("transfer_funds", { p_source_account_id: parsed.data.sourceAccountId, p_destination_account_id: parsed.data.destinationAccountId,
    p_amount: parsed.data.amount, p_transaction_date: parsed.data.transactionDate, p_transaction_time: parsed.data.transactionTime, p_reference: parsed.data.reference,
    p_notes: parsed.data.notes, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.transfer_group_id) return { ok: false, message: error?.message?.includes("locked") ? "Transfers are locked until hosted acceptance passes." : "Transfer was not posted. Check account balances." };
  refreshFinance(); return { ok: true, id: String(data.transfer_group_id), message: "Paired account transfer recorded." };
}

export async function saveAccountReconciliation(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = reconciliationSchema.safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "This reconciliation request expired." : parsed.error.issues[0]?.message ?? "Review the reconciliation." };
  const { supabase } = await requireOwner(); const key = requestKey.data;
  const { data, error } = await supabase.rpc("save_account_reconciliation", { p_account_id: parsed.data.accountId, p_as_of_date: parsed.data.asOfDate,
    p_actual_balance: parsed.data.actualBalance, p_notes: parsed.data.notes, p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.reconciliation_id) return { ok: false, message: "Reconciliation could not be saved. Use a reason when revising an existing date." };
  refreshFinance(); return { ok: true, id: String(data.reconciliation_id), message: `Reconciliation recorded. Difference: ₹${data.difference}.` };
}

export async function reverseFinanceMovement(input: unknown, requestKeyInput: unknown): Promise<ActionResult> {
  const parsed = z.object({ movementId: z.string().uuid(), transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(1000) }).safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: "Choose a movement, correction date, reason and valid request key." };
  const { supabase } = await requireOwner(); const key = requestKey.data;
  const { data, error } = await supabase.rpc("reverse_finance_movement", { p_movement_id: parsed.data.movementId, p_transaction_date: parsed.data.transactionDate, p_reason: parsed.data.reason,
    p_request_key: key, p_request_hash: digest(parsed.data) });
  if (error || !data?.reversal_id) return { ok: false, message: "Movement could not be reversed. A linked reversal or special workflow may already exist." };
  refreshFinance(); return { ok: true, id: String(data.reversal_id), message: "Linked reversal recorded." };
}
