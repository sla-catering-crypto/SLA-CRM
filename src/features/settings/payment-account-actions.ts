"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { paymentAccountSchema, upiPaymentAccountInputSchema } from "./payment-account-schema";

const requestKeySchema = z.string().uuid();
export type PaymentAccountActionResult = { ok: boolean; message: string; accountId?: string };

function invalidateAccountViews(accountId?: string) {
  revalidatePath("/settings/payment-accounts");
  revalidatePath("/settings/business-policies");
  revalidatePath("/bookings/new");
  revalidatePath("/bookings");
  if (accountId) revalidatePath(`/settings/payment-accounts/${accountId}`);
}

export async function savePaymentAccount(input: unknown, requestKeyInput: unknown): Promise<PaymentAccountActionResult> {
  const parsed = paymentAccountSchema.safeParse(input);
  const requestKey = requestKeySchema.safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) {
    return { ok: false, message: parsed.success ? "This account request expired. Review the form and try again." : parsed.error.issues[0]?.message ?? "Check the account details." };
  }
  const value = parsed.data;
  try {
    const { supabase } = await requireOwner();
    const requestHash = createHash("sha256").update(JSON.stringify(value)).digest("hex");
    const isBank = value.accountType === "bank";
    const { data, error } = await supabase.rpc("save_payment_account", {
      p_account_id: value.accountId || null,
      p_account_type: value.accountType,
      p_account_name: value.accountName,
      p_account_nickname: value.nickname,
      p_notes: value.notes,
      p_account_holder_name: isBank ? value.accountHolderName : null,
      p_bank_name: isBank ? value.bankName : null,
      p_account_number: isBank ? value.accountNumber : null,
      p_confirm_account_number: isBank ? value.confirmAccountNumber : null,
      p_ifsc_code: isBank ? value.ifscCode : null,
      p_branch_name: isBank ? value.branchName : null,
      p_account_kind: isBank ? value.accountKind : null,
      p_opening_balance: value.openingBalance === "" ? null : value.openingBalance,
      p_opening_date: value.openingBalance === "" ? null : value.openingDate,
      p_is_default: value.isDefault,
      p_request_key: requestKey.data,
      p_request_hash: requestHash,
    });
    if (error || !data?.account_id) {
      const message = error?.message ?? "";
      if (message.includes("bank account already exists")) return { ok: false, message: "That bank account is already configured." };
      if (message.includes("opening balance is already recorded")) return { ok: false, message: "This account already has an opening balance. Use a linked correction instead of entering it again." };
      if (message.includes("account numbers do not match")) return { ok: false, message: "The bank account numbers do not match." };
      if (message.includes("bank account details are invalid")) return { ok: false, message: "Check the account number, IFSC code, bank name and account type." };
      return { ok: false, message: "Payment account could not be saved. Verify the Phase 3.13 migration and your Super Admin access." };
    }
    invalidateAccountViews(data.account_id);
    return { ok: true, accountId: data.account_id, message: "Payment account saved." };
  } catch {
    return { ok: false, message: "Payment account could not be saved. Confirm the hosted migration and Super Admin access." };
  }
}

export async function getPaymentAccountForEdit(accountIdInput: unknown): Promise<{ ok: boolean; message: string; account: Record<string, unknown> | null }> {
  const accountId = z.string().uuid().safeParse(accountIdInput);
  if (!accountId.success) return { ok: false, message: "Choose a valid payment account.", account: null };
  try {
    const { supabase } = await requireOwner();
    const { data, error } = await supabase.rpc("get_payment_account_for_edit", { p_account_id: accountId.data });
    if (error || !data) return { ok: false, message: "Account details could not be loaded. Check owner access and migration status.", account: null };
    return { ok: true, message: "Account details loaded.", account: data as Record<string, unknown> };
  } catch {
    return { ok: false, message: "Account details could not be loaded. Check Super Admin access.", account: null };
  }
}

async function setAccountFlag(accountIdInput: unknown, value: unknown, operation: "set_payment_account_active" | "set_default_payment_account"): Promise<PaymentAccountActionResult> {
  const accountId = z.string().uuid().safeParse(accountIdInput);
  if (!accountId.success || typeof value !== "boolean") return { ok: false, message: "Choose a valid payment account and state." };
  try {
    const { supabase } = await requireOwner();
    const args = operation === "set_payment_account_active"
      ? { p_account_id: accountId.data, p_active: value }
      : { p_account_id: accountId.data, p_is_default: value };
    const { error } = await supabase.rpc(operation, args);
    if (error) return { ok: false, message: "Account status could not be updated. Check whether the bank has active UPI IDs." };
    invalidateAccountViews(accountId.data);
    return { ok: true, accountId: accountId.data, message: "Payment account updated." };
  } catch {
    return { ok: false, message: "Payment account could not be updated. Confirm Super Admin access." };
  }
}

export async function setPaymentAccountActive(accountIdInput: unknown, activeInput: unknown) {
  return setAccountFlag(accountIdInput, activeInput, "set_payment_account_active");
}

export async function setDefaultPaymentAccount(accountIdInput: unknown, defaultInput: unknown) {
  return setAccountFlag(accountIdInput, defaultInput, "set_default_payment_account");
}

export async function saveUpiPaymentAccount(input: unknown, requestKeyInput: unknown): Promise<PaymentAccountActionResult> {
  const parsed = upiPaymentAccountInputSchema.safeParse(input);
  const requestKey = requestKeySchema.safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "This UPI request expired. Try again." : parsed.error.issues[0]?.message ?? "Check the UPI account details." };
  try {
    const { supabase } = await requireOwner();
    const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
    const { data, error } = await supabase.rpc("save_upi_payment_account", {
      p_id: parsed.data.id || null,
      p_upi_id: parsed.data.upiId,
      p_account_holder_name: parsed.data.accountHolderName,
      p_application: parsed.data.application,
      p_registered_mobile: parsed.data.registeredMobile,
      p_bank_account_id: parsed.data.bankAccountId,
      p_qr_image_path: parsed.data.qrImagePath,
      p_display_name: parsed.data.displayName,
      p_is_default: parsed.data.isDefault,
      p_active: parsed.data.active,
      p_request_key: requestKey.data,
      p_request_hash: requestHash,
    });
    if (error || !data?.upi_account_id) {
      if (error?.message.includes("UPI ID already exists")) return { ok: false, message: "That active UPI ID is already configured." };
      if (error?.message.includes("linked bank account must be active")) return { ok: false, message: "Choose an active bank account for this UPI ID." };
      return { ok: false, message: "UPI account could not be saved. Check the linked bank account and Phase 3.13 migration." };
    }
    invalidateAccountViews();
    return { ok: true, accountId: data.upi_account_id, message: "UPI account saved." };
  } catch {
    return { ok: false, message: "UPI account could not be saved. Confirm Super Admin access." };
  }
}

export async function setUpiPaymentAccountState(upiIdInput: unknown, activeInput: unknown, defaultInput: unknown): Promise<PaymentAccountActionResult> {
  const id = z.string().uuid().safeParse(upiIdInput);
  if (!id.success || typeof activeInput !== "boolean" || typeof defaultInput !== "boolean") return { ok: false, message: "Choose a valid UPI ID and state." };
  try {
    const { supabase } = await requireOwner();
    const { error } = await supabase.rpc("set_upi_payment_account_state", {
      p_id: id.data, p_active: activeInput, p_is_default: defaultInput,
    });
    if (error) return { ok: false, message: "UPI account could not be updated. Check its linked bank account." };
    invalidateAccountViews();
    return { ok: true, accountId: id.data, message: "UPI account updated." };
  } catch {
    return { ok: false, message: "UPI account could not be updated. Confirm Super Admin access." };
  }
}
