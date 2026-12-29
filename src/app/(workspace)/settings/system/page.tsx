import appPackage from "../../../../../package.json";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, FormSection } from "@/components/page-layout";
import { Phase5AcceptancePanel } from "@/features/settings/phase5-acceptance-panel";
import { requireOwner } from "@/lib/auth/owner";

function safeHost(value: string | undefined) {
  if (!value) return "Not configured";
  try { return new URL(value).host; } catch { return "Invalid URL configuration"; }
}

export default async function SystemInformationPage() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.rpc("get_finance_readiness");
  const { data: acceptanceData, error: acceptanceError } = await supabase.rpc("get_phase5_acceptance_status");
  const readiness = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const deploymentHost = safeHost(process.env.NEXT_PUBLIC_APP_URL);
  const supabaseHost = safeHost(process.env.NEXT_PUBLIC_SUPABASE_URL);
  return <PageContainer><div className="content-column">
    <PageHeader title="System information" current="System information" description="Application runtime and owner-visible hosted service readiness." />
    <FormSection title="Application runtime" description="Values describe the server currently serving this request; they do not certify production deployment. ">
      <dl className="system-information-list">
        <div><dt>Application</dt><dd>SLA_CRM {appPackage.version}</dd></div>
        <div><dt>Node.js runtime</dt><dd>{process.version}</dd></div>
        <div><dt>Application host</dt><dd>{deploymentHost}</dd></div>
        <div><dt>Supabase Cloud host</dt><dd>{supabaseHost}</dd></div>
        <div><dt>Backup restoration</dt><dd>Not verified by this application</dd></div>
      </dl>
    </FormSection>
    <FormSection title="Hosted financial readiness" description="Read-only signals returned by the hosted finance readiness RPC.">
      {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Hosted readiness unavailable" subtitle="The finance readiness RPC could not be read. Review the Phase 5 installation and owner RLS verification." /> : <dl className="system-information-list">
        <div><dt>Business policy verified</dt><dd>{readiness.phase3_verified === true ? "Verified" : "Not verified"}</dd></div>
        <div><dt>Outside Vanta posting gate</dt><dd>{readiness.phase4_enabled === true ? "Enabled" : "Disabled"}</dd></div>
        <div><dt>Finance posting gate</dt><dd>{readiness.phase5_enabled === true ? "Enabled" : "Disabled"}</dd></div>
        <div><dt>Private bill bucket</dt><dd>{readiness.bill_bucket_exists === true ? "Present" : "Unavailable"}</dd></div>
        <div><dt>Unallocated incurred expenses</dt><dd>{typeof readiness.unallocated_expense_count === "number" ? readiness.unallocated_expense_count.toLocaleString("en-IN") : "Unavailable"}</dd></div>
      </dl>}
    </FormSection>
    <FormSection title="Phase 5 acceptance and activation" description="Owner-only synthetic acceptance, explicit approval, audited posting activation, and post-activation verification.">
      <Phase5AcceptancePanel
        initialStatus={acceptanceError ? null : acceptanceData}
        unavailableMessage={acceptanceError ? "Apply and verify migration 024, then reload this page in the authenticated Super Admin session with MFA (AAL2). No gate or owner-check flag was changed." : null}
      />
    </FormSection>
    <InlineNotification kind="info" lowContrast hideCloseButton title="Owner approval is required" subtitle="The acceptance runner uses rollback-only synthetic writes. Production posting changes only after all acceptance stages pass and the active Super Admin explicitly approves and activates the gate." />
  </div></PageContainer>;
}
