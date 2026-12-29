"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/owner";

export type Phase5AcceptanceActionResult = {
  ok: boolean;
  message: string;
  acceptance?: unknown;
};

async function callOwnerAcceptanceRpc(
  rpcName: string,
  args?: Record<string, string | boolean>,
): Promise<Phase5AcceptanceActionResult> {
  const { supabase } = await requireOwner();
  const { error } = args
    ? await supabase.rpc(rpcName, args)
    : await supabase.rpc(rpcName);

  if (error) return { ok: false, message: error.message };

  const { data: acceptance, error: statusError } = await supabase.rpc("get_phase5_acceptance_status");
  if (statusError) return { ok: false, message: statusError.message };

  revalidatePath("/settings/system");
  revalidatePath("/finance/expenses/new");
  revalidatePath("/finance/expenses");
  return { ok: true, message: "The hosted acceptance workflow completed this step.", acceptance };
}

export async function runPhase5AcceptanceTests(): Promise<Phase5AcceptanceActionResult> {
  return callOwnerAcceptanceRpc("run_phase5_acceptance_tests");
}

export async function approvePhase5Acceptance(
  runId: string,
  ownerAcknowledged: boolean,
): Promise<Phase5AcceptanceActionResult> {
  return callOwnerAcceptanceRpc("approve_phase5_acceptance", {
    p_run_id: runId,
    p_owner_acknowledged: ownerAcknowledged,
  });
}

export async function activatePhase5Posting(
  runId: string,
  ownerAcknowledged: boolean,
): Promise<Phase5AcceptanceActionResult> {
  return callOwnerAcceptanceRpc("activate_phase5_posting", {
    p_run_id: runId,
    p_owner_acknowledged: ownerAcknowledged,
  });
}

export async function verifyPhase5PostActivation(
  runId: string,
): Promise<Phase5AcceptanceActionResult> {
  return callOwnerAcceptanceRpc("verify_phase5_post_activation", { p_run_id: runId });
}
