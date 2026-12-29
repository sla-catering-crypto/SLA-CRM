import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { InvitationForm } from "@/features/users/forms";
import { requireOwner } from "@/lib/auth/owner";

export default async function NewUserPage() {
  await requireOwner();
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="Invite a user" current="Invite user" description="The account stays inactive until the invited identity sets its password and accepts this invitation." actions={<Link className="cds--btn cds--btn--tertiary" href="/settings/users">Back to users</Link>} />
    <section className="form-section"><div className="form-section__heading"><h2>Profile and role</h2><p>Super Admin elevation is not available in ordinary invitations.</p></div><InvitationForm /></section>
  </div></PageContainer>;
}
