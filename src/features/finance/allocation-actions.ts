"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { allocationTotalMatches, exactAllocationTotal } from "./allocation-model";

export type AllocationActionResult = { ok: boolean; message: string; allocationSetId?: string; revision?: number };

const allocationSchema = z.object({
  expenseId: z.string().uuid(),
  requestKey: z.string().uuid(),
  reason: z.string().trim().min(3).max(1000),
  allocations: z.array(z.object({ bookingId: z.string().uuid(), amount: z.string().trim().regex(/^\d{1,14}(?:\.\d{1,2})?$/).refine((value) => exactAllocationTotal([value]) !== null) })).min(2).max(100),
});

export async function allocateExpenseAcrossBookings(input: unknown): Promise<AllocationActionResult> {
  const parsed = allocationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter at least two bookings, valid exact amounts and an allocation reason." };
  const bookingIds = parsed.data.allocations.map((row) => row.bookingId);
  if (new Set(bookingIds).size !== bookingIds.length) return { ok: false, message: "Each booking can appear only once in an allocation." };
  if (exactAllocationTotal(parsed.data.allocations.map((row) => row.amount)) === null) {
    return { ok: false, message: "The allocation total is outside the supported INR range." };
  }

  const { supabase } = await requireOwner();
  const { data: expense, error: expenseError } = await supabase.from("expenses")
    .select("id,amount,booking_id,expense_classification,status")
    .eq("id", parsed.data.expenseId).maybeSingle();
  if (expenseError || !expense || expense.status !== "incurred" || expense.booking_id || expense.expense_classification !== "unallocated") {
    return { ok: false, message: "This bill is not an incurred unallocated expense. Refresh the list and review its current classification." };
  }
  if (!allocationTotalMatches(String(expense.amount), parsed.data.allocations.map((row) => row.amount))) return { ok: false, message: "The booking amounts must add up exactly to the bill total." };

  const payload = { expenseId: parsed.data.expenseId, allocations: parsed.data.allocations, reason: parsed.data.reason };
  const requestHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const { data, error } = await supabase.rpc("allocate_expense_across_bookings", {
    p_expense_id: parsed.data.expenseId,
    p_allocations: parsed.data.allocations.map((row) => ({ booking_id: row.bookingId, amount: row.amount })),
    p_reason: parsed.data.reason,
    p_request_key: parsed.data.requestKey,
    p_request_hash: requestHash,
  });
  if (error || !data?.allocation_set_id) {
    return { ok: false, message: error?.message?.includes("Phase 5 acceptance")
      ? "Booking cost allocation is locked until hosted Phase 5 acceptance passes. No allocation was recorded."
      : error?.message?.includes("financial period is closed") || error?.message?.includes("reopen the incurred month")
        ? "This expense month is closed. Reopen it with an audited reason before changing its allocation."
        : "The allocation was not saved. Verify the Phase 10 migration and owner MFA session, then refresh the bill." };
  }
  revalidatePath("/finance/allocations");
  revalidatePath("/finance/expenses");
  revalidatePath(`/finance/expenses/${parsed.data.expenseId}`);
  revalidatePath("/reports");
  return { ok: true, message: `Exact bill total allocated across ${parsed.data.allocations.length} bookings.`, allocationSetId: String(data.allocation_set_id), revision: Number(data.revision) };
}
