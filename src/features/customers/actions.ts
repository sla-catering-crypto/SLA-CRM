"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { customerSchema } from "./customer-schema";

export type CustomerActionState = { ok: boolean; message: string; customerId?: string };

const optionalId = z.string().uuid().or(z.literal(""));
const requestIdSchema = z.string().uuid();

export async function saveCustomer(_previous: CustomerActionState, form: FormData): Promise<CustomerActionState> {
  const customerId = optionalId.safeParse(form.get("customer_id"));
  const requestId = requestIdSchema.safeParse(form.get("request_id"));
  const revision = z.coerce.number().int().positive().optional().safeParse(form.get("revision") || undefined);
  const parsed = customerSchema.safeParse({
    fullName: form.get("full_name"),
    mobile: form.get("mobile"),
    alternateMobile: form.get("alternate_mobile") ?? "",
    address: form.get("address") ?? "",
    notes: form.get("notes") ?? "",
  });
  if (!customerId.success || !requestId.success || !revision.success || !parsed.success) {
    return { ok: false, message: parsed.success ? "Customer form is invalid. Reload and try again." : parsed.error.issues[0]?.message ?? "Check customer details." };
  }
  if (customerId.data && revision.data === undefined) return { ok: false, message: "Customer revision is missing. Reload the form." };
  const { supabase } = await requireOwner();
  const request = { customerId: customerId.data || null, revision: revision.data ?? null, ...parsed.data };
  const requestHash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const { data, error } = await supabase.rpc("save_customer", {
    p_customer_id: customerId.data || null,
    p_expected_revision: revision.data ?? null,
    p_full_name: parsed.data.fullName,
    p_mobile: parsed.data.mobile,
    p_alternate_mobile: parsed.data.alternateMobile || null,
    p_address: parsed.data.address,
    p_notes: parsed.data.notes,
    p_request_key: requestId.data,
    p_request_hash: requestHash,
  });
  if (error || !data?.customer_id) return { ok: false, message: "Customer could not be saved. Check the form or reload if another edit was made." };
  revalidatePath("/customers");
  revalidatePath(`/customers/${data.customer_id}`);
  return { ok: true, customerId: data.customer_id, message: customerId.data ? "Customer details saved." : "Customer created." };
}

export async function archiveCustomer(customerId: string, revision: number, requestId: string): Promise<CustomerActionState> {
  if (!z.string().uuid().safeParse(customerId).success || !z.number().int().positive().safeParse(revision).success || !requestIdSchema.safeParse(requestId).success) {
    return { ok: false, message: "Customer archive request is invalid." };
  }
  const { supabase } = await requireOwner();
  const requestHash = createHash("sha256").update(JSON.stringify({ customerId, revision })).digest("hex");
  const { error } = await supabase.rpc("archive_customer", {
    p_customer_id: customerId, p_expected_revision: revision, p_request_key: requestId, p_request_hash: requestHash,
  });
  if (error) return { ok: false, message: "Customer could not be archived. Check active bookings or reload the record." };
  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  return { ok: true, message: "Customer archived." };
}

export async function restoreArchivedCustomer(customerId: string, revision: number, requestId: string): Promise<CustomerActionState> {
  if (!z.string().uuid().safeParse(customerId).success || !z.number().int().positive().safeParse(revision).success || !requestIdSchema.safeParse(requestId).success) {
    return { ok: false, message: "Customer restore request is invalid." };
  }
  const { supabase } = await requireOwner();
  const requestHash = createHash("sha256").update(JSON.stringify({ customerId, revision })).digest("hex");
  const { error } = await supabase.rpc("restore_archived_customer", {
    p_customer_id: customerId,
    p_expected_revision: revision,
    p_request_key: requestId,
    p_request_hash: requestHash,
  });
  if (error) return { ok: false, message: error.code === "PGRST202" ? "Customer recovery is unavailable until the Phase 10 database migration is installed." : "Customer could not be restored. Reload the recycle bin if another change was made." };
  revalidatePath("/customers");
  revalidatePath("/settings/recycle-bin");
  revalidatePath(`/customers/${customerId}`);
  return { ok: true, customerId, message: "Customer restored. Booking and payment history was preserved." };
}
