"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import Decimal from "decimal.js";
import { requireOwner } from "@/lib/auth/owner";

const amountPattern = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;
const budgetInput = z.object({
  id: z.string().uuid().optional(), expectedRevision: z.coerce.number().int().positive().optional(),
  year: z.coerce.number().int().min(2000).max(2200), month: z.coerce.number().int().min(1).max(12),
  total: z.string().regex(amountPattern), notes: z.string().max(2000), reason: z.string().trim().min(3).max(1000),
  allocations: z.array(z.object({ categoryId: z.string().uuid(), amount: z.string().regex(amountPattern) })).max(100),
});

export async function saveBudgetAction(_previous: { error: string; budgetId?: string }, formData: FormData): Promise<{ error: string; budgetId?: string }> {
  const allocationsRaw = String(formData.get("allocations") ?? "[]");
  let allocations: unknown;
  try { allocations = JSON.parse(allocationsRaw); } catch { return { error: "Budget category allocations are invalid." }; }
  const parsed = budgetInput.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    expectedRevision: String(formData.get("revision") ?? "") || undefined,
    year: formData.get("year"), month: formData.get("month"), total: formData.get("total"), notes: formData.get("notes") ?? "",
    reason: formData.get("reason"), allocations,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Enter valid budget details." };
  const total = new Decimal(parsed.data.total);
  const allocationTotal = parsed.data.allocations.reduce((sum, row) => sum.plus(row.amount), new Decimal(0));
  if (allocationTotal.gt(total)) return { error: "Category allocations cannot exceed the total monthly budget." };
  const budget = {
    ...(parsed.data.id ? { id: parsed.data.id, expected_revision: parsed.data.expectedRevision } : {}),
    year: parsed.data.year, month: parsed.data.month, total_amount: total.toFixed(2), notes: parsed.data.notes, reason: parsed.data.reason,
    allocations: parsed.data.allocations.map((row) => ({ category_id: row.categoryId, amount: new Decimal(row.amount).toFixed(2) })),
  };
  const requestHash = createHash("sha256").update(JSON.stringify(budget)).digest("hex");
  const { supabase } = await requireOwner();
  const result = await supabase.rpc("save_monthly_budget", { p_budget: budget, p_request_key: randomUUID(), p_request_hash: requestHash });
  if (result.error) return { error: result.error.message.includes("Phase 8") ? "The Phase 8 database migration is not available." : result.error.message };
  revalidatePath("/budgets"); revalidatePath("/budgets/history"); revalidatePath("/budgets/analysis");
  return { error: "", budgetId: result.data?.budget_id as string | undefined };
}

export async function approveBudgetAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const revision = Number(formData.get("revision"));
  if (!id || !Number.isInteger(revision) || revision < 1) redirect("/budgets?error=Budget%20revision%20is%20invalid");
  const input = { id, revision };
  const { supabase } = await requireOwner();
  const result = await supabase.rpc("approve_monthly_budget", { p_budget_id: id, p_expected_revision: revision, p_request_key: randomUUID(), p_request_hash: createHash("sha256").update(JSON.stringify(input)).digest("hex") });
  revalidatePath("/budgets"); revalidatePath(`/budgets/${id}`); revalidatePath("/budgets/history");
  if (result.error) redirect(`/budgets/${id}?error=${encodeURIComponent(result.error.message)}`);
}
