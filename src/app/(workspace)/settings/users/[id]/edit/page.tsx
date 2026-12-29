import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { PermissionOverrideForm, ProfileEditForm, StaffIdentityLinkManager, type StaffLinkCandidate, type StaffProfileLink } from "@/features/users/forms";
import { getManagedProfile } from "@/features/users/queries";
import { requireOwner } from "@/lib/auth/owner";

export default async function EditUserPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const { supabase } = await requireOwner();
  const profile = await getManagedProfile(id);
  if (!profile || profile.role_code === "super_admin") notFound();
  const { data, error } = await supabase.rpc("get_user_permission_overrides", { p_user_id: profile.id });
  const overrides = error ? [] : (data ?? []) as Array<{ permission_code: string; allowed: boolean }>;
  const [candidateResult, linkResult] = profile.role_code === "staff" ? await Promise.all([
    supabase.rpc("get_unlinked_worker_records"), supabase.rpc("get_worker_profile_links", { p_profile_id: profile.id }),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  const candidates = (candidateResult.data ?? []) as StaffLinkCandidate[];
  const links = (linkResult.data ?? []) as StaffProfileLink[];
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title={`Edit ${profile.display_name}`} current="Edit user" description="Profile changes and permission overrides require a fresh Super Admin MFA session." actions={<Link className="cds--btn cds--btn--tertiary" href={`/settings/users/${profile.id}`}>View profile</Link>} />
    <section className="form-section"><div className="form-section__heading"><h2>Profile and account status</h2></div><ProfileEditForm profile={profile} /></section>
    <section className="form-section"><div className="form-section__heading"><h2>Permission overrides</h2><p>The role template is the baseline. Explicit denial takes precedence over an explicit grant or role default. Super Admin-only permissions are locked.</p></div>
      {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Permission overrides unavailable" subtitle="Apply and verify the Phase 9 migration before editing individual access." /> : <PermissionOverrideForm key={`${profile.id}-${profile.access_revision}`} profile={profile} currentOverrides={overrides} />}
    </section>
    {profile.role_code === "staff" ? <section className="form-section"><StaffIdentityLinkManager profileId={profile.id} candidates={candidates} links={links} /></section> : null}
  </div></PageContainer>;
}
