"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { appUrl } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { workspacePermissionSucceeded } from "@/lib/auth/workspace-access";

export type AuthActionState = { error: string };
const emailSchema = z.email().max(254);
const passwordSchema = z.string().min(12).max(128);

export async function login(_state: AuthActionState, form: FormData): Promise<AuthActionState> {
  const email = emailSchema.safeParse(form.get("email"));
  const password = z.string().min(1).safeParse(form.get("password"));
  if (!email.success || !password.success) return { error: "Enter a valid email address and password." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.data.trim().toLowerCase(), password: password.data });
  if (error || !data.user) return { error: "Sign in failed. Check your details and try again." };
  const { data: profile } = await supabase.from("profiles")
    .select("role_code, active").eq("id", data.user.id).maybeSingle();
  const { data: workspaceAllowed, error: permissionError } = await supabase.rpc("has_permission", { p_permission_code: "workspace.access" });
  if (!profile?.active || !workspacePermissionSucceeded(workspaceAllowed, permissionError)) {
    await supabase.auth.signOut();
    return { error: "Sign in failed. Check your details and try again." };
  }
  await supabase.rpc("record_profile_sign_in");
  redirect(profile.role_code === "super_admin" ? "/mfa" : "/");
}

export async function requestPasswordReset(_state: AuthActionState, form: FormData): Promise<AuthActionState> {
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  const supabase = await createSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${appUrl()}/auth/callback?next=reset-password` });
  return { error: "If the account exists, a recovery link has been sent." };
}

export async function updatePassword(_state: AuthActionState, form: FormData): Promise<AuthActionState> {
  const password = passwordSchema.safeParse(form.get("password"));
  const confirm = form.get("confirm");
  if (!password.success || password.data !== confirm) return { error: "Use a matching password of at least 12 characters." };
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Recovery session expired. Request another link." };
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return { error: "Password could not be updated. Request another link." };
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?recovered=1");
}

export async function logout() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}
