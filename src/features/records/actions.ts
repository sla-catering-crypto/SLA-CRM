"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { lifecycleFailureMessage } from "./lifecycle-failure-message";

export type RecordLifecycleType = "customer" | "booking" | "outside_vanta" | "meal_session" | "staff_assignment" | "supplier" | "expense" | "purchase_record" | "bill_attachment" | "payment_attachment" | "quotation" | "customer_document" | "document" | "budget_draft" | "profile";
export type RecordLifecycleAction = "archive" | "remove" | "restore" | "permanent_delete";
export type RecordActionResult = { ok: boolean; message: string; state?: string };

const actionSchema = z.object({
  entityType: z.enum(["customer", "booking", "outside_vanta", "meal_session", "staff_assignment", "supplier", "expense", "purchase_record", "bill_attachment", "payment_attachment", "quotation", "customer_document", "document", "budget_draft", "profile"]),
  entityId: z.string().uuid(),
  action: z.enum(["archive", "remove", "restore", "permanent_delete"]),
  reason: z.string().trim().min(3).max(500),
  confirmation: z.string().max(6).optional(),
});

function requestHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function manageRecordLifecycle(input: unknown): Promise<RecordActionResult> {
  const parsed = actionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a record, action and reason before continuing." };
  const { supabase } = await requireOwner();
  const payload = parsed.data;
  const { data, error } = await supabase.rpc("manage_record_lifecycle", {
    p_entity_type: payload.entityType,
    p_entity_id: payload.entityId,
    p_action: payload.action,
    p_reason: payload.reason,
    p_confirmation: payload.confirmation ?? "",
    p_request_key: crypto.randomUUID(),
    p_request_hash: requestHash(payload),
  });
  if (error || !data?.current_state) {
    return { ok: false, message: lifecycleFailureMessage(payload.action, error) };
  }
  for (const path of ["/customers", "/bookings", "/outside-vanta", "/finance", "/finance/expenses", "/finance/suppliers", "/budgets", "/documents", "/settings/recycle-bin", "/reports", "/"]) revalidatePath(path);
  return { ok: true, state: String(data.current_state), message: payload.action === "restore" ? "Record restored." : payload.action === "permanent_delete" ? "Eligible draft permanently deleted." : payload.action === "archive" ? "Record archived." : "Record moved to the Recycle Bin." };
}

export async function previewRecordLifecycle(entityType: RecordLifecycleType, entityId: string): Promise<Record<string, unknown> | null> {
  if (!z.string().uuid().safeParse(entityId).success) return null;
  const { supabase } = await requireOwner({ mfa: false });
  const { data, error } = await supabase.rpc("preview_record_lifecycle", { p_entity_type: entityType, p_entity_id: entityId });
  return error || typeof data !== "object" || data === null ? null : data as Record<string, unknown>;
}

export async function previewRecordLifecycleBatch(entityType: RecordLifecycleType, entityIds: string[]): Promise<Record<string, unknown>[]> {
  const parsed = z.array(z.string().uuid()).min(1).max(100).safeParse(entityIds);
  if (!parsed.success) return [];
  const { supabase } = await requireOwner({ mfa: false });
  const { data, error } = await supabase.rpc("preview_record_lifecycle_batch", { p_entity_type: entityType, p_entity_ids: parsed.data });
  return error || !Array.isArray(data) ? [] : data.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null);
}

export async function manageRecordLifecycleBatch(input: unknown): Promise<RecordActionResult> {
  const parsed = z.object({
    entityType: z.enum(["customer", "booking", "outside_vanta", "meal_session", "staff_assignment", "supplier", "expense", "purchase_record", "bill_attachment", "payment_attachment", "quotation", "customer_document", "document", "budget_draft", "profile"]),
    entityIds: z.array(z.string().uuid()).min(1).max(100),
    action: z.enum(["archive", "remove", "restore", "permanent_delete"]),
    reason: z.string().trim().min(3).max(500),
    confirmation: z.string().max(6).optional(),
  }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Select eligible records and enter a cleanup reason." };
  if (new Set(parsed.data.entityIds).size !== parsed.data.entityIds.length) return { ok: false, message: "The selected records contain duplicates." };
  const { supabase } = await requireOwner();
  const payload = parsed.data;
  const { error } = await supabase.rpc("manage_record_lifecycle_batch", {
    p_entity_type: payload.entityType,
    p_entity_ids: payload.entityIds,
    p_action: payload.action,
    p_reason: payload.reason,
    p_confirmation: payload.confirmation ?? "",
    p_request_key: crypto.randomUUID(),
    p_request_hash: requestHash(payload),
  });
  if (error) return { ok: false, message: payload.action === "permanent_delete" ? "Bulk deletion was not approved. Check fresh MFA and every selected record's dependencies." : "Bulk action was not completed. Refresh the selected records and review their dependencies." };
  for (const path of ["/customers", "/bookings", "/outside-vanta", "/finance", "/finance/expenses", "/finance/suppliers", "/budgets", "/documents", "/settings/recycle-bin", "/reports", "/"]) revalidatePath(path);
  return { ok: true, message: `${payload.entityIds.length} selected record${payload.entityIds.length === 1 ? "" : "s"} updated.` };
}
