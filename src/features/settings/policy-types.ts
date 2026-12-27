import { z } from "zod";

export const businessPolicySchema = z.object({
  version: z.number().int().positive(),
  gst_registration_status: z.enum(["unregistered", "registered"]),
  gst_collection_enabled: z.boolean(),
  gst_tax_invoices_enabled: z.boolean(),
  per_plate_enabled: z.boolean(),
  fixed_contract_enabled: z.boolean(),
  advance_required: z.boolean(),
  minimum_advance: z.string().or(z.number()).transform(String),
  allowed_payment_methods: z.array(z.enum(["cash", "upi", "bank_transfer"])),
  fixed_discount_enabled: z.boolean(),
  percentage_discount_enabled: z.boolean(),
  percentage_discount_basis: z.enum(["full_subtotal"]),
  cancellation_policy: z.literal("case_by_case"),
  customer_credit_enabled: z.boolean(),
  vehicle_charge_mode: z.literal("separate"),
  currency: z.literal("INR"),
  currency_precision: z.literal(2),
  timezone: z.literal("Asia/Kolkata"),
  time_format: z.literal("12_hour"),
  effective_at: z.string(),
  updated_by: z.string().uuid().nullable(),
  updated_at: z.string(),
});

export type BusinessPolicy = z.infer<typeof businessPolicySchema>;

export const businessPolicyStatusSchema = z.object({
  installation_status: z.enum(["installed", "missing"]),
  verification_status: z.enum(["verified", "migration_missing", "no_effective_policy", "invalid_configuration"]),
  active_version: z.number().int().positive().nullable(),
  effective_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  updated_by: z.string().uuid().nullable(),
  updated_by_name: z.string().nullable().optional().default(null),
  missing_configuration: z.array(z.string()),
  allowed_payment_methods: z.array(z.enum(["cash", "upi", "bank_transfer"])),
  policy: z.unknown().nullable(),
});
export type BusinessPolicyStatus = Omit<z.infer<typeof businessPolicyStatusSchema>, "policy"> & { policy: BusinessPolicy | null };

export const receivingAccountSchema = z.object({
  id: z.string().uuid(),
  account_name: z.string(),
  account_type: z.enum(["cash", "bank"]),
  account_nickname: z.string().optional().default(""),
  is_default: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
  account_holder_name: z.string().nullable().optional().default(null),
  bank_name: z.string().nullable().optional().default(null),
  masked_account_number: z.string().optional().default(""),
});
export type ReceivingAccount = z.infer<typeof receivingAccountSchema>;

export const upiPaymentAccountSchema = z.object({
  id: z.string().uuid(),
  upi_id: z.string(),
  display_name: z.string(),
  application: z.enum(["phonepe", "google_pay", "paytm", "bhim", "other"]),
  bank_account_id: z.string().uuid(),
  is_default: z.boolean(),
  active: z.boolean(),
});
export type UpiPaymentAccount = z.infer<typeof upiPaymentAccountSchema>;

export function parseBusinessPolicy(value: unknown): BusinessPolicy | null {
  const result = businessPolicySchema.safeParse(value);
  return result.success ? result.data : null;
}

export function parseBusinessPolicyStatus(value: unknown): BusinessPolicyStatus | null {
  const result = businessPolicyStatusSchema.safeParse(value);
  if (!result.success) return null;
  const policy = result.data.policy === null ? null : parseBusinessPolicy(result.data.policy);
  return { ...result.data, policy };
}
