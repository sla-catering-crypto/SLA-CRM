import Link from "next/link";
import { notFound } from "next/navigation";
import { Tag } from "@carbon/react";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { getManagedProfile } from "@/features/users/queries";
import { requireOwner } from "@/lib/auth/owner";

export default async function UserDetailPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const { supabase } = await requireOwner();
  const profile = await getManagedProfile(id);
  if (!profile) notFound();
  const { data: overrideData, error: overrideError } = profile.role_code === "super_admin"
    ? { data: [], error: null }
    : await supabase.rpc("get_user_permission_overrides", { p_user_id: profile.id });
  const overrides = overrideError ? [] : (overrideData ?? []) as Array<{ permission_code: string; allowed: boolean }>;
  const grants = overrides.filter((permission) => permission.allowed).length;
  const denials = overrides.filter((permission) => !permission.allowed).length;
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title={profile.display_name} current="User profile" description={`${profile.profile_code} · ${profile.email}`} actions={<><Link className="cds--btn cds--btn--tertiary" href="/settings/users">All users</Link>{profile.role_code !== "super_admin" ? <Link className="cds--btn cds--btn--primary" href={`/settings/users/${profile.id}/edit`}>Edit access</Link> : null}</>} />
    <section className="summary-grid"><SummaryTile label="Role"><span>{profile.role_code.replaceAll("_", " ")}</span></SummaryTile><SummaryTile label="Status"><Tag type={profile.active ? "green" : "red"}>{profile.active ? "Active" : "Inactive"}</Tag></SummaryTile><SummaryTile label="Permission grants">{grants}</SummaryTile><SummaryTile label="Permission denials">{denials}</SummaryTile></section>
    <section className="form-section"><div className="form-section__heading"><h2>Profile details</h2></div><dl className="user-profile-details">
      <div><dt>Mobile</dt><dd>{profile.mobile_number ?? "Not provided"}</dd></div><div><dt>Designation</dt><dd>{profile.designation || "Not provided"}</dd></div>
      <div><dt>Joining date</dt><dd>{profile.joining_date ?? "Not provided"}</dd></div><div><dt>Created</dt><dd>{new Date(profile.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</dd></div>
      <div><dt>Last sign-in</dt><dd>{profile.last_sign_in_at ? new Date(profile.last_sign_in_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Never"}</dd></div>
    </dl></section>
    {profile.role_code !== "super_admin" ? <section className="form-section"><div className="form-section__heading"><h2>Individual permission changes</h2><p>Role defaults apply unless a stored grant or denial overrides that one permission.</p></div>
      {overrideError ? <p>Permission override history is unavailable. Apply and verify Phase 9 first.</p> : overrides.length ? <ul>{overrides.map((item) => <li key={item.permission_code}><code>{item.permission_code}</code>: {item.allowed ? "granted" : "denied"}</li>)}</ul> : <p>No individual overrides; the role template applies.</p>}
    </section> : null}
  </div></PageContainer>;
}
