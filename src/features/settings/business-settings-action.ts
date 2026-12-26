"use server";

import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";

export type SettingsState = { message: string; ok: boolean };
const nameSchema = z.string().trim().min(1).max(160);

export async function updateBusinessName(_state: SettingsState, form: FormData): Promise<SettingsState> {
  const parsed = nameSchema.safeParse(form.get("business_name"));
  if (!parsed.success) return { message: "Enter a business name of up to 160 characters.", ok: false };
  const { supabase } = await requireOwner();
  const { error } = await supabase.rpc("set_business_name", { p_business_name: parsed.data });
  if (error) return { message: "Business name could not be saved. Try again.", ok: false };
  return { message: "Business name saved.", ok: true };
}
