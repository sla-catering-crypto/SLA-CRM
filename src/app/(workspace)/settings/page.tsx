import Link from "next/link";
import { PageContainer, PageHeader, ContentColumn, FormSection } from "@/components/page-layout";
import { ThemePreferenceControl } from "@/features/theme/theme-preference-control";
import { BusinessSettingsForm } from "@/features/settings/business-settings-form";
import { parseBusinessPolicy } from "@/features/settings/policy-types";
import { requireOwner } from "@/lib/auth/owner";

export default async function SettingsPage() {
  const { supabase, profile, user } = await requireOwner();
  const [{ data: settings }, { data: rawPolicy }] = await Promise.all([
    supabase.from("business_settings").select("business_name, timezone, currency").eq("singleton", true).maybeSingle(),
    supabase.rpc("get_business_policy"),
  ]);
  const policy = parseBusinessPolicy(rawPolicy);
  return <PageContainer><ContentColumn>
    <PageHeader title="Settings" current="Settings" description="Owner account and business configuration." />
    <FormSection title="Account security" description="Your active owner account requires an authenticator code at sign in.">
      <p>{profile.display_name} · {user.email} · Super Admin</p>
    </FormSection>
    <FormSection title="Business settings" description="Business identity and regional defaults are stored in the hosted database.">
      {settings ? <><BusinessSettingsForm name={settings.business_name} /><p>Currency: {settings.currency} · Timezone: {settings.timezone}</p></> : <p>Business settings are awaiting the owner bootstrap script.</p>}
    </FormSection>
    <FormSection title="Tax registration" description="Tax status is shown here; GST collection remains disabled under the approved policy.">
      {policy ? <p>GST registration status: {policy.gst_registration_status === "unregistered" ? "Unregistered" : "Registered"} · GST collection: Disabled · GST tax invoices: Disabled</p> : <p>Tax registration status is unavailable until a business policy is configured.</p>}
      <Link href="/settings/business-policies">Review Business Policies</Link>
    </FormSection>
    <FormSection title="Payment accounts" description="Cash, bank and UPI receiving accounts are managed separately from customer payment history.">
      <Link href="/settings/payment-accounts">Manage Payment Accounts</Link>
    </FormSection>
    <FormSection title="Appearance" description="The system option follows your device preference. Your choice is stored in this browser only.">
      <ThemePreferenceControl />
    </FormSection>
    <p className="settings-deferred-note">Additional user management arrives in Phase 9. Recovery and Auth settings are managed in Supabase Dashboard.</p>
  </ContentColumn></PageContainer>;
}
