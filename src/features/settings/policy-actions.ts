"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { parseBusinessPolicyStatus, type BusinessPolicyStatus } from "./policy-types";

const policyInputSchema = z.object({
  gstRegistrationStatus: z.literal("unregistered"),
  gstCollectionEnabled: z.literal(false),
  gstTaxInvoicesEnabled: z.literal(false),
  perPlateEnabled: z.boolean(),
  fixedContractEnabled: z.boolean(),
  advanceRequired: z.boolean(),
  minimumAdvance: z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/),
  allowedPaymentMethods: z.array(z.enum(["cash", "upi", "bank_transfer"])).min(1),
  fixedDiscountEnabled: z.boolean(),
  percentageDiscountEnabled: z.boolean(),
  percentageDiscountBasis: z.literal("full_subtotal"),
  customerCreditEnabled: z.boolean(),
  effectiveAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type PolicyActionResult = { ok: boolean; message: string; version?: number };
export type PolicyStatusActionResult = { ok: boolean; message: string; status: BusinessPolicyStatus | null };

export async function verifyBusinessPolicy(): Promise<PolicyStatusActionResult> {
  try {
    const { supabase } = await requireOwner();
    const { data, error } = await supabase.rpc("get_business_policy_status");
    if (error) return { ok: false, status: null, message: "Policy verification is unavailable. Apply the Phase 3.13 migration, then reload the status." };
    const status = parseBusinessPolicyStatus(data);
    if (!status) return { ok: false, status: null, message: "The policy status response is incomplete. Review the hosted policy schema and migration version." };
    return {
      ok: status.verification_status === "verified",
      status,
      message: status.verification_status === "verified"
        ? `Policy version ${status.active_version} is verified.`
        : `Policy is not verified: ${status.missing_configuration.join("; ") || status.verification_status}.`,
    };
  } catch {
    return { ok: false, status: null, message: "Policy status could not be checked. Confirm the signed-in Super Admin profile and hosted migration state." };
  }
}

export async function installInitialBusinessPolicy(): Promise<PolicyStatusActionResult> {
  try {
    const { supabase } = await requireOwner();
    const { data, error } = await supabase.rpc("ensure_initial_business_policy");
    if (error) return { ok: false, status: null, message: "Initial policy setup is unavailable. Apply the Phase 3.13 migration and confirm Super Admin access." };
    const status = parseBusinessPolicyStatus(data);
    if (!status) return { ok: false, status: null, message: "The setup response could not be verified. Check hosted policy history before retrying." };
    revalidatePath("/settings/business-policies");
    revalidatePath("/bookings/new");
    return {
      ok: status.verification_status === "verified",
      status,
      message: status.verification_status === "verified"
        ? `Policy version ${status.active_version} is ready. Existing policy history was preserved.`
        : `Policy setup did not produce a verified active version: ${status.missing_configuration.join("; ") || status.verification_status}.`,
    };
  } catch {
    return { ok: false, status: null, message: "Initial policy setup could not complete. Confirm the signed-in Super Admin profile and hosted migration state." };
  }
}

export async function saveBusinessPolicy(input: unknown, requestKeyInput: unknown): Promise<PolicyActionResult> {
  const parsed = policyInputSchema.safeParse(input);
  const requestKey = z.string().uuid().safeParse(requestKeyInput);
  if (!parsed.success || !requestKey.success) return { ok: false, message: parsed.success ? "The policy request expired. Review the policy and try again." : parsed.error.issues[0]?.message ?? "Check the policy settings." };
  if (!parsed.data.perPlateEnabled && !parsed.data.fixedContractEnabled) return { ok: false, message: "Keep at least one pricing mode enabled." };
  if (!parsed.data.fixedDiscountEnabled && !parsed.data.percentageDiscountEnabled) return { ok: false, message: "Keep at least one discount mode enabled." };
  try {
    const { supabase } = await requireOwner();
    const policy = {
      ...parsed.data,
      effectiveAt: new Date(`${parsed.data.effectiveAt}T00:00:00+05:30`).toISOString(),
      minimumAdvance: parsed.data.advanceRequired ? parsed.data.minimumAdvance : "0.00",
    };
    const requestHash = createHash("sha256").update(JSON.stringify(policy)).digest("hex");
    const { data, error } = await supabase.rpc("set_business_policy", {
      p_policy: policy,
      p_request_key: requestKey.data,
      p_request_hash: requestHash,
    });
    if (error || !data?.version) return { ok: false, message: "Policy change could not be saved. Check hosted migration status and try again." };
    revalidatePath("/settings/business-policies");
    revalidatePath("/bookings");
    return { ok: true, version: data.version, message: `Business policy version ${data.version} was saved.` };
  } catch {
    return { ok: false, message: "Policy change could not be saved. Check owner access and hosted migration status." };
  }
}
