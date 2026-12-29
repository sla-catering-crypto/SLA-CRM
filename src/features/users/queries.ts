import { requireOwner } from "@/lib/auth/owner";

export interface ManagedProfile {
  id: string;
  profile_code: string;
  email: string;
  display_name: string;
  mobile_number: string | null;
  role_code: "super_admin" | "admin" | "accountant" | "staff";
  active: boolean;
  designation: string;
  joining_date: string | null;
  last_sign_in_at: string | null;
  created_at: string;
  access_revision: number;
  invitation_status: string | null;
}

export interface ManagedInvitation {
  id: string;
  email: string;
  display_name: string;
  role_code: "admin" | "accountant" | "staff";
  status: "reserved" | "sent" | "accepted" | "revoked" | "expired" | "failed";
  created_at: string;
  sent_at: string | null;
  expires_at: string;
  profile_id: string | null;
}

export async function getManagedProfiles() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.rpc("get_managed_profiles");
  if (error) throw new Error("User directory is unavailable. Apply and verify the Phase 9 migration first.");
  return (data ?? []) as ManagedProfile[];
}

export async function getManagedInvitations() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.rpc("get_managed_invitations");
  if (error) throw new Error("Invitation records are unavailable. Apply and verify the Phase 9 migration first.");
  return (data ?? []) as ManagedInvitation[];
}

export async function getManagedProfile(id: string) {
  const profiles = await getManagedProfiles();
  return profiles.find((profile) => profile.id === id) ?? null;
}
