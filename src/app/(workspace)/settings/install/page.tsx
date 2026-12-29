import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { InstallPanel } from "@/features/pwa/install-panel";
import { requireOwner } from "@/lib/auth/owner";

export default async function InstallSettingsPage() {
  await requireOwner();
  return <PageContainer><ContentColumn>
    <PageHeader title="Install SLA CRM" current="Install application" description="Use the catering workspace as an app where your browser supports installation." />
    <InstallPanel />
  </ContentColumn></PageContainer>;
}
