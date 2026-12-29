import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recordServerPerformance } from "@/lib/performance/supabase-fetch";
import type { PermissionCode, AppRole } from "./permissions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { workspacePermissionSucceeded } from "./workspace-access";

export interface ActiveProfile {
  id: string;
  display_name: string;
  role_code: AppRole;
  active: boolean;
}

export const getRequestAuthContext = cache(async () => {
  const startedAt = performance.now();
  const [supabase, requestHeaders] = await Promise.all([createSupabaseServerClient(), headers()]);
  const correlationId = requestHeaders.get("x-sla-request-id") ?? undefined;
  // Protected server work retains a fresh Auth-server check for revocation.
  const authStartedAt = performance.now();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  recordServerPerformance("auth.get_user", authStartedAt, { auth_calls: 1 }, correlationId);
  if (authError || !authData.user) redirect("/login");

  const profileStartedAt = performance.now();
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("id, display_name, role_code, active")
    .eq("id", authData.user.id).maybeSingle();
  recordServerPerformance("auth.profile_lookup", profileStartedAt, { database_requests: 1 }, correlationId);
  if (profileError || !profile?.active) {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/access-denied");
  }

  const permissionStartedAt = performance.now();
  const { data: workspaceAllowed, error: permissionError } = await supabase.rpc("has_permission", { p_permission_code: "workspace.access" });
  recordServerPerformance("auth.workspace_permission", permissionStartedAt, { rpc_calls: 1 }, correlationId);
  if (!workspacePermissionSucceeded(workspaceAllowed, permissionError)) redirect("/access-denied");
  recordServerPerformance("auth.request_context", startedAt, { auth_calls: 1, database_requests: 1, rpc_calls: 1 }, correlationId);
  return { supabase, profile: profile as ActiveProfile, user: authData.user };
});

export async function requireActiveProfile() {
  return getRequestAuthContext();
}

const getEffectivePermission = cache(async (supabase: SupabaseClient, permission: PermissionCode): Promise<boolean> => {
  const startedAt = performance.now();
  const { data, error } = await supabase.rpc("has_permission", { p_permission_code: permission });
  recordServerPerformance("auth.permission_lookup", startedAt, { database_requests: 1 }, (await headers()).get("x-sla-request-id") ?? undefined);
  return !error && data === true;
});

export async function hasPermission(supabase: SupabaseClient, permission: PermissionCode): Promise<boolean> {
  return getEffectivePermission(supabase, permission);
}

export async function requirePermission(permission: PermissionCode, options: { mfa?: boolean } = {}) {
  const identity = await requireActiveProfile();
  if (!(await hasPermission(identity.supabase, permission))) redirect("/access-denied");
  if (options.mfa) {
    const startedAt = performance.now();
    const { data, error } = await identity.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    recordServerPerformance("auth.mfa_assurance", startedAt, { auth_calls: 1 }, (await headers()).get("x-sla-request-id") ?? undefined);
    if (error || data?.currentLevel !== "aal2") redirect("/mfa");
  }
  return identity;
}

export async function requireRecordAccess<T>(
  permission: PermissionCode,
  authorizeRecord: (identity: Awaited<ReturnType<typeof requireActiveProfile>>) => Promise<T | null>,
) {
  const identity = await requirePermission(permission);
  const record = await authorizeRecord(identity);
  if (record === null) redirect("/access-denied");
  return { ...identity, record };
}

export async function requireOwner(options: { mfa?: boolean } = {}) {
  const identity = await requireActiveProfile();
  if (identity.profile.role_code !== "super_admin") redirect("/access-denied");
  if (options.mfa !== false) {
    const startedAt = performance.now();
    const { data: assurance, error } = await identity.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    recordServerPerformance("auth.owner_mfa_assurance", startedAt, { auth_calls: 1 }, (await headers()).get("x-sla-request-id") ?? undefined);
    if (error || assurance?.currentLevel !== "aal2") redirect("/mfa");
  }
  return identity;
}

export const requireSuperAdmin = requireOwner;
