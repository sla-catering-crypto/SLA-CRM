import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requireOwner(options: { mfa?: boolean } = {}) {
  const supabase = await createSupabaseServerClient();
  const { data: userResult, error: userError } = await supabase.auth.getUser();
  if (userError || !userResult.user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("id, display_name, role_code, active")
    .eq("id", userResult.user.id).maybeSingle();
  if (profileError || !profile?.active || profile.role_code !== "super_admin") redirect("/access-denied");
  if (options.mfa !== false) {
    const { data: assurance, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || assurance?.currentLevel !== "aal2") redirect("/mfa");
  }
  return { supabase, profile, user: userResult.user };
}
