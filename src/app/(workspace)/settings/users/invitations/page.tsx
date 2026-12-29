import Link from "next/link";
import { Tag } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { InvitationActions } from "@/features/users/forms";
import { getManagedInvitations } from "@/features/users/queries";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate } from "@/lib/format/india";
import type { ResponsiveTableRow } from "@/components/responsive-data-table";
import { ResponsiveDataTable } from "@/components/responsive-data-table";

export default async function InvitationsPage() {
  await requireOwner();
  const invitations = await getManagedInvitations();
  const rows: ResponsiveTableRow[] = invitations.map((invitation) => ({
    id: invitation.id,
    searchText: `${invitation.email} ${invitation.display_name} ${invitation.role_code} ${invitation.status}`,
    cells: [invitation.display_name, invitation.email, invitation.role_code, <Tag key={`${invitation.id}-status`} type={invitation.status === "accepted" ? "green" : invitation.status === "sent" ? "blue" : invitation.status === "revoked" || invitation.status === "expired" || invitation.status === "failed" ? "red" : "warm-gray"}>{invitation.status}</Tag>, formatDate(invitation.created_at), invitation.sent_at ? formatDate(invitation.sent_at) : "—", formatDate(invitation.expires_at), <InvitationActions key={`${invitation.id}-actions`} invitationId={invitation.id} status={invitation.status} />],
  }));
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="Invitation history" current="Invitations" description="Pending invitations expire after seven days. Supabase email delivery follows the configured Auth template and expiry settings." actions={<Link className="cds--btn cds--btn--primary" href="/settings/users/new">Invite user</Link>} />
    <ResponsiveDataTable headers={["Name", "Email", "Role", "Status", "Created", "Sent", "Expires", "Actions"]} rows={rows} label="User invitations" searchable pageSize={10} priorityColumns={[0,1,3]} />
  </div></PageContainer>;
}
