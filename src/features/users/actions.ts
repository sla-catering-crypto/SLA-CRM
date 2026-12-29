"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appUrl } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireOwner } from "@/lib/auth/owner";

export interface UserActionState { ok: boolean; message: string }

const invitationSchema = z.object({
  email: z.email().trim().toLowerCase().max(254),
  displayName: z.string().trim().min(1).max(120),
  mobileNumber: z.string().trim().max(20).optional(),
  roleCode: z.enum(["admin", "accountant", "staff"]),
  designation: z.string().trim().max(120).optional(),
  joiningDate: z.string().date().optional().or(z.literal("")),
  reason: z.string().trim().min(8).max(500),
});

function formString(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export async function createUserInvitation(_state: UserActionState, form: FormData): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  const parsed = invitationSchema.safeParse({
    email: formString(form, "email"), displayName: formString(form, "displayName"), mobileNumber: formString(form, "mobileNumber"),
    roleCode: formString(form, "roleCode"), designation: formString(form, "designation"), joiningDate: formString(form, "joiningDate"), reason: formString(form, "reason"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the invitation details." };

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); }
  catch { return { ok: false, message: "Invitation delivery is unavailable. Configure the server-only SUPABASE_SECRET_KEY in the deployment environment." }; }

  const value = parsed.data;
  const { data: invitationId, error: reservationError } = await supabase.rpc("reserve_user_invitation", {
    p_email: value.email, p_display_name: value.displayName, p_mobile_number: value.mobileNumber || null,
    p_role_code: value.roleCode, p_designation: value.designation ?? "", p_joining_date: value.joiningDate || null, p_reason: value.reason,
  });
  if (reservationError || typeof invitationId !== "string") return { ok: false, message: "The invitation could not be reserved. Check for an existing profile or invitation." };

  let invitedUserId: string | null = null;
  try {
    const redirectTo = `${appUrl()}/auth/callback?next=accept-invitation&invitation=${encodeURIComponent(invitationId)}`;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(value.email, { redirectTo });
    if (error || !data.user) throw new Error("invite_failed");
    invitedUserId = data.user.id;
    let completionError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { error: errorAfterRetry } = await supabase.rpc("complete_user_invitation", { p_invitation_id: invitationId, p_auth_user_id: invitedUserId });
      completionError = errorAfterRetry;
      if (!completionError) break;
    }
    if (completionError) return { ok: false, message: "Supabase sent the invitation, but profile linking needs administrator repair. Open the invitation record and contact the owner before sending another." };
  } catch {
    await supabase.rpc("revoke_user_invitation", { p_invitation_id: invitationId, p_reason: "Supabase Auth invitation delivery failed." });
    return { ok: false, message: "Supabase could not send the invitation. Confirm Auth email delivery settings and that this email is not already registered." };
  }

  revalidatePath("/settings/users");
  revalidatePath("/settings/users/invitations");
  redirect(`/settings/users/invitations?created=${encodeURIComponent(invitationId)}`);
}

const profileUpdateSchema = z.object({
  userId: z.uuid(), displayName: z.string().trim().min(1).max(120), mobileNumber: z.string().trim().max(20).optional(),
  roleCode: z.enum(["admin", "accountant", "staff"]), designation: z.string().trim().max(120).optional(),
  joiningDate: z.string().date().optional().or(z.literal("")), active: z.enum(["true", "false"]), wasActive: z.enum(["true", "false"]),
  expectedRevision: z.coerce.number().int().positive(), reason: z.string().trim().min(8).max(500),
});

export async function updateManagedProfile(_state: UserActionState, form: FormData): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  const parsed = profileUpdateSchema.safeParse({
    userId: formString(form, "userId"), displayName: formString(form, "displayName"), mobileNumber: formString(form, "mobileNumber"),
    roleCode: formString(form, "roleCode"), designation: formString(form, "designation"), joiningDate: formString(form, "joiningDate"),
    active: formString(form, "active"), wasActive: formString(form, "wasActive"), expectedRevision: formString(form, "expectedRevision"), reason: formString(form, "reason"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the profile changes." };
  const value = parsed.data;
  if (value.active === "true" && value.wasActive === "false") {
    try {
      const { error: unbanError } = await createSupabaseAdminClient().auth.admin.updateUserById(value.userId, { ban_duration: "none" });
      if (unbanError) return { ok: false, message: "Supabase could not reactivate Auth sign-in. The profile remains unchanged." };
    } catch { return { ok: false, message: "Configure the server-only SUPABASE_SECRET_KEY before reactivating Auth sign-in." }; }
  }
  const { error } = await supabase.rpc("update_managed_profile", {
    p_user_id: value.userId, p_display_name: value.displayName, p_mobile_number: value.mobileNumber || null,
    p_role_code: value.roleCode, p_designation: value.designation ?? "", p_joining_date: value.joiningDate || null,
    p_active: value.active === "true", p_expected_revision: value.expectedRevision, p_reason: value.reason,
  });
  if (error) return { ok: false, message: "The profile changed or the requested role/status is not allowed. Reload and review the current profile." };
  if (value.active === "false") {
    try { await createSupabaseAdminClient().auth.admin.updateUserById(value.userId, { ban_duration: "876000h" }); }
    catch { /* Live profile checks still deny protected app and RLS access. */ }
  }
  revalidatePath("/settings/users");
  revalidatePath(`/settings/users/${value.userId}`);
  redirect(`/settings/users/${value.userId}?updated=1`);
}

export async function linkVerifiedStaffProfile(_state: UserActionState, form: FormData): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  const profileId = formString(form, "profileId");
  const bookingStaffId = formString(form, "bookingStaffId");
  const verified = formString(form, "identityVerified");
  const reason = formString(form, "reason");
  if (!z.uuid().safeParse(profileId).success || !z.uuid().safeParse(bookingStaffId).success || verified !== "confirmed" || !z.string().trim().min(8).max(500).safeParse(reason).success) {
    return { ok: false, message: "Confirm the identity independently and enter a reason before linking." };
  }
  const { error } = await supabase.rpc("link_verified_staff_profile", { p_profile_id: profileId, p_booking_staff_id: bookingStaffId, p_reason: reason });
  if (error) return { ok: false, message: "The worker record could not be linked. It may already be linked or the profile is not an active Staff account." };
  revalidatePath(`/settings/users/${profileId}/edit`);
  return { ok: true, message: "Verified worker record linked. No historical records were changed." };
}

export async function revokeVerifiedStaffLink(linkId: string, reason: string): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  if (!z.uuid().safeParse(linkId).success || !z.string().trim().min(8).max(500).safeParse(reason).success) return { ok: false, message: "Provide a link and reason." };
  const { error } = await supabase.rpc("revoke_verified_staff_profile_link", { p_link_id: linkId, p_reason: reason });
  if (error) return { ok: false, message: "The active worker link could not be revoked." };
  revalidatePath("/settings/users");
  return { ok: true, message: "Future assigned-event access was revoked. Historical records remain unchanged." };
}

export async function resendUserInvitation(invitationId: string): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  if (!z.uuid().safeParse(invitationId).success) return { ok: false, message: "Invalid invitation." };
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); } catch { return { ok: false, message: "Configure the server-only Supabase secret key before resending invitations." }; }
  const { data, error } = await supabase.rpc("get_managed_invitations");
  const invitation = !error && Array.isArray(data) ? data.find((row: { id?: string; status?: string; email?: string; expires_at?: string }) => row.id === invitationId) as { status?: string; email?: string; expires_at?: string } | undefined : undefined;
  if (!invitation || invitation.status !== "sent" || !invitation.email || !invitation.expires_at || Date.parse(invitation.expires_at) <= Date.now()) {
    return { ok: false, message: "Only a current sent invitation can be resent. Expired and revoked invitations need a new invitation." };
  }
  const redirectTo = `${appUrl()}/auth/callback?next=accept-invitation&invitation=${encodeURIComponent(invitationId)}`;
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(invitation.email, { redirectTo });
  if (inviteError) return { ok: false, message: "Supabase could not resend this invitation. Check Auth delivery settings or the recipient’s account state." };
  revalidatePath("/settings/users/invitations");
  return { ok: true, message: "Invitation resend requested." };
}

export async function revokeUserInvitation(invitationId: string, reason: string): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  const validatedId = z.uuid().safeParse(invitationId);
  const validatedReason = z.string().trim().min(8).max(500).safeParse(reason);
  if (!validatedId.success || !validatedReason.success) return { ok: false, message: "Provide a valid invitation and a reason of at least 8 characters." };
  const { data: userId, error } = await supabase.rpc("revoke_user_invitation", { p_invitation_id: invitationId, p_reason: reason });
  if (error) return { ok: false, message: "The invitation is no longer pending or could not be revoked." };
  if (typeof userId === "string") {
    try { await createSupabaseAdminClient().auth.admin.updateUserById(userId, { ban_duration: "876000h" }); }
    catch { /* The database profile remains inactive and protected requests are denied immediately. */ }
  }
  revalidatePath("/settings/users/invitations");
  revalidatePath("/settings/users");
  return { ok: true, message: "Invitation revoked. The profile remains inactive; active JWTs are still subject to live database profile checks." };
}

export async function setUserPermissionOverrides(_state: UserActionState, form: FormData): Promise<UserActionState> {
  const { supabase } = await requireOwner();
  const userId = formString(form, "userId");
  const expectedRevision = Number(formString(form, "expectedRevision"));
  const reason = formString(form, "reason");
  let overrides: unknown;
  try { overrides = JSON.parse(formString(form, "overrides")); } catch { return { ok: false, message: "Permission changes are malformed. Refresh and try again." }; }
  if (!z.uuid().safeParse(userId).success || !Number.isInteger(expectedRevision) || expectedRevision < 1 || !z.string().trim().min(8).max(500).safeParse(reason).success || !Array.isArray(overrides)) {
    return { ok: false, message: "Check the permission changes and reason." };
  }
  const { error } = await supabase.rpc("set_user_permission_overrides", { p_user_id: userId, p_overrides: overrides, p_expected_revision: expectedRevision, p_reason: reason });
  if (error) return { ok: false, message: "Permission changes were rejected. Refresh the profile and review its latest revision." };
  revalidatePath(`/settings/users/${userId}`);
  revalidatePath(`/settings/users/${userId}/edit`);
  return { ok: true, message: "Effective permission overrides saved and audited." };
}

export async function acceptInvitation(_state: UserActionState, form: FormData): Promise<UserActionState> {
  const invitationId = formString(form, "invitationId");
  const password = formString(form, "password");
  const confirmation = formString(form, "confirmPassword");
  if (!z.uuid().safeParse(invitationId).success || !z.string().min(12).max(128).safeParse(password).success || password !== confirmation) {
    return { ok: false, message: "Use a matching password of at least 12 characters." };
  }
  const supabase = await (await import("@/lib/supabase/server")).createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user?.email) return { ok: false, message: "This invitation session has expired. Ask the Super Admin to resend it." };
  const { error: passwordError } = await supabase.auth.updateUser({ password });
  if (passwordError) return { ok: false, message: "Password setup failed. Request a fresh invitation or password recovery link." };
  const { error } = await supabase.rpc("accept_user_invitation", { p_invitation_id: invitationId });
  if (error) return { ok: false, message: "This invitation is invalid, expired, revoked or already used. Ask the Super Admin to send a new invitation." };
  await supabase.rpc("record_profile_sign_in");
  redirect("/");
}
