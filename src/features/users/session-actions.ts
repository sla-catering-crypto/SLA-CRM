"use server";

import { requireActiveProfile } from "@/lib/auth/owner";
import type { UserActionState } from "./actions";

export async function revokeOtherSessions(): Promise<UserActionState> {
  const { supabase } = await requireActiveProfile();
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError || assurance?.currentLevel !== "aal2") return { ok: false, message: "Verify an authenticator factor first, then retry session revocation." };
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { ok: false, message: "Supabase could not revoke other sessions. The current session remains active." };
  return { ok: true, message: "Other refresh-token sessions were revoked. The current browser remains signed in." };
}
