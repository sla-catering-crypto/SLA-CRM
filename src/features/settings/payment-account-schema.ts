import { z } from "zod";

const accountName = z.string().trim().min(1).max(100);
const nickname = z.string().trim().max(100);
const notes = z.string().trim().max(1000);
const openingBalance = z.string().trim().regex(/^\d{0,14}(\.\d{1,2})?$/, "Enter a non-negative amount with up to two decimal places.");
const openingDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}, "Choose a real calendar date.").or(z.literal(""));

const cashAccountSchema = z.object({
  accountType: z.literal("cash"),
  accountId: z.string().uuid().or(z.literal("")),
  accountName,
  nickname,
  notes,
  openingBalance,
  openingDate,
  isDefault: z.boolean(),
});

const bankAccountSchema = z.object({
  accountType: z.literal("bank"),
  accountId: z.string().uuid().or(z.literal("")),
  accountName,
  nickname,
  notes,
  accountHolderName: z.string().trim().min(1).max(120),
  bankName: z.string().trim().min(1).max(120),
  accountNumber: z.string().trim().regex(/^\d{1,24}$/, "Enter digits only. Leading zeroes are preserved."),
  confirmAccountNumber: z.string().trim().regex(/^\d{1,24}$/),
  ifscCode: z.string().trim().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, "Enter a valid 11-character IFSC code.").transform((value) => value.toUpperCase()),
  branchName: z.string().trim().max(120),
  accountKind: z.enum(["savings", "current"]),
  openingBalance,
  openingDate,
  isDefault: z.boolean(),
}).refine((value) => value.accountNumber === value.confirmAccountNumber, {
  path: ["confirmAccountNumber"], message: "Account numbers do not match.",
});

export const paymentAccountSchema = z.discriminatedUnion("accountType", [cashAccountSchema, bankAccountSchema]).superRefine((value, context) => {
  if (value.openingBalance !== "" && !value.openingDate) {
    context.addIssue({ code: "custom", path: ["openingDate"], message: "Choose the actual opening-balance date." });
  }
});
export type PaymentAccountInput = z.infer<typeof paymentAccountSchema>;

export const upiPaymentAccountInputSchema = z.object({
  id: z.string().uuid().or(z.literal("")),
  upiId: z.string().trim().min(3).max(255).regex(/^[A-Za-z0-9._-]+@[A-Za-z0-9][A-Za-z0-9.-]+$/, "Enter a valid UPI ID.").transform((value) => value.toLowerCase()),
  accountHolderName: z.string().trim().min(1).max(120),
  application: z.enum(["phonepe", "google_pay", "paytm", "bhim", "other"]),
  registeredMobile: z.string().trim().max(20),
  bankAccountId: z.string().uuid(),
  qrImagePath: z.string().max(500),
  displayName: z.string().trim().min(1).max(100),
  isDefault: z.boolean(),
  active: z.boolean(),
});
export type UpiPaymentAccountInput = z.infer<typeof upiPaymentAccountInputSchema>;

export const paymentAccountListSchema = z.object({
  accounts: z.array(z.object({
    id: z.string().uuid(), account_name: z.string(), account_type: z.enum(["cash", "bank"]),
    account_nickname: z.string(), notes: z.string(), active: z.boolean(), is_default: z.boolean(),
    account_holder_name: z.string().nullable(), bank_name: z.string().nullable(),
    masked_account_number: z.string(), ifsc_code: z.string().nullable(), branch_name: z.string().nullable(),
    account_kind: z.enum(["savings", "current"]).nullable(), opening_balance_recorded: z.boolean(),
    opening_balance: z.string().nullable(), current_balance: z.string(),
    created_at: z.string(), updated_at: z.string(),
  })),
  upi_accounts: z.array(z.object({
    id: z.string().uuid(), upi_id: z.string(), display_name: z.string(), account_holder_name: z.string(),
    application: z.enum(["phonepe", "google_pay", "paytm", "bhim", "other"]), registered_mobile: z.string(),
    bank_account_id: z.string().uuid(), bank_account_name: z.string(), masked_bank_account_number: z.string(),
    qr_image_path: z.string(), is_default: z.boolean(), active: z.boolean(), created_at: z.string(), updated_at: z.string(),
  })),
});
export type PaymentAccountList = z.infer<typeof paymentAccountListSchema>;
