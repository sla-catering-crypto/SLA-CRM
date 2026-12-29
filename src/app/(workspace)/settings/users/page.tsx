import Link from "next/link";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { getManagedProfiles } from "@/features/users/queries";
import { UserDirectory } from "@/features/users/user-directory";
import { requireOwner } from "@/lib/auth/owner";

export default async function UsersPage() {
  await requireOwner();
  const profiles = await getManagedProfiles();
  const pending = profiles.filter((profile) => profile.invitation_status === "sent").length;
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="User management" current="Users" description="Manage invited profiles and review access status." actions={<Link className="cds--btn cds--btn--primary" href="/settings/users/new">Invite user</Link>} />
    <section className="summary-grid" aria-label="Profile summary">
      <SummaryTile label="Total profiles">{profiles.length}</SummaryTile>
      <SummaryTile label="Active users">{profiles.filter((profile) => profile.active).length}</SummaryTile>
      <SummaryTile label="Inactive users">{profiles.filter((profile) => !profile.active).length}</SummaryTile>
      <SummaryTile label="Pending invitations">{pending}</SummaryTile>
    </section>
    <UserDirectory profiles={profiles} />
    <nav className="user-management-links" aria-label="User administration"><Link href="/settings/users/invitations">Invitation history</Link><Link href="/settings/roles">Roles and permissions</Link><Link href="/settings/activity-logs">Activity logs</Link></nav>
  </div></PageContainer>;
}
