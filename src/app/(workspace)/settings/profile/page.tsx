import Link from "next/link";
import { Tag } from "@carbon/react";
import { PageContainer, PageHeader, FormSection } from "@/components/page-layout";
import { requireActiveProfile } from "@/lib/auth/owner";

const roleLabel: Record<string, string> = { super_admin: "Super Admin", admin: "Admin", accountant: "Accountant", staff: "Staff" };

export default async function MyProfilePage() {
  const { profile, user } = await requireActiveProfile();
  return <PageContainer><div className="content-column">
    <PageHeader title="My profile" current="My profile" />
    <FormSection title="Account details">
      <dl className="user-profile-details">
        <div><dt>Name</dt><dd>{profile.display_name}</dd></div>
        <div><dt>Email</dt><dd>{user.email ?? "Unavailable"}</dd></div>
        <div><dt>Role</dt><dd><Tag type="blue">{roleLabel[profile.role_code] ?? "User"}</Tag></dd></div>
        <div><dt>Status</dt><dd><Tag type={profile.active ? "green" : "red"}>{profile.active ? "Active" : "Inactive"}</Tag></dd></div>
      </dl>
    </FormSection>
    <nav className="profile-settings-links" aria-label="Profile settings">
      <Link className="cds--btn cds--btn--tertiary" href="/settings/sessions">Session security</Link>
      {profile.role_code === "super_admin" ? <Link className="cds--btn cds--btn--tertiary" href="/settings">Business settings</Link> : null}
    </nav>
  </div></PageContainer>;
}
