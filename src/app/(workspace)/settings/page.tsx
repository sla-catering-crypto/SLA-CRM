import { PageContainer, PageHeader, ContentColumn, FormSection } from "@/components/page-layout";
import { ThemePreferenceControl } from "@/features/theme/theme-preference-control";
import { BusinessSettingsForm } from "@/features/settings/business-settings-form";
import { parseBusinessPolicy } from "@/features/settings/policy-types";
import { requireOwner } from "@/lib/auth/owner";
import { permissionDefinitions } from "@/lib/auth/permissions";
import { SettingsDirectory } from "@/features/settings/settings-directory";

export default async function SettingsPage() {
  const { supabase, profile, user } = await requireOwner();
  const [{ data: settings }, { data: rawPolicy }] = await Promise.all([
    supabase.from("business_settings").select("business_name, timezone, currency").eq("singleton", true).maybeSingle(),
    supabase.rpc("get_business_policy"),
  ]);
  const policy = parseBusinessPolicy(rawPolicy);
  return <PageContainer><ContentColumn>
    <PageHeader title="Settings" current="Settings" />
    <SettingsDirectory permissions={permissionDefinitions.map(([code]) => code)} roleCode={profile.role_code} />
    <FormSection title="Account" >
      <p>{profile.display_name} · {user.email} · Super Admin</p>
    </FormSection>
    <div id="business-profile"><FormSection title="Business profile">
      {settings ? <><BusinessSettingsForm name={settings.business_name} /><p>Currency: {settings.currency} · Timezone: {settings.timezone}</p></> : <p>Business settings are awaiting the owner bootstrap script.</p>}
    </FormSection></div>
    <FormSection title="Business policy">
      {policy ? <p>GST registration: {policy.gst_registration_status === "unregistered" ? "Unregistered" : "Registered"} · GST collection and tax invoices: Disabled</p> : <p>Policy status is unavailable.</p>}
    </FormSection>
    <div id="appearance"><FormSection title="Appearance">
      <ThemePreferenceControl />
    </FormSection></div>
  </ContentColumn></PageContainer>;
}
