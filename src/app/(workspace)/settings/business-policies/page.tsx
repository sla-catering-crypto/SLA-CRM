import { ContentColumn, FormSection, PageContainer, PageHeader } from "@/components/page-layout";
import { BusinessPolicyForm } from "@/features/settings/business-policy-form";
import { parseBusinessPolicyStatus, receivingAccountSchema } from "@/features/settings/policy-types";
import { PolicyStatusPanel } from "@/features/settings/policy-status-panel";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatTime } from "@/lib/format/india";

export default async function BusinessPoliciesPage() {
  const { supabase } = await requireOwner();
  const [{ data: rawStatus, error: statusError }, { data: rawAccounts }, { data: history }, { count: upiCount }] = await Promise.all([
    supabase.rpc("get_business_policy_status"),
    supabase.from("accounts").select("id, account_name, account_type").eq("active", true).order("account_name"),
    supabase.from("business_policy_versions").select("version, effective_at, updated_at, updated_by").order("version", { ascending: false }).limit(20),
    supabase.from("upi_payment_accounts").select("id", { count: "exact", head: true }).eq("active", true),
  ]);
  const status = statusError ? null : parseBusinessPolicyStatus(rawStatus);
  const policy = status?.policy ?? null;
  const accounts = (rawAccounts ?? []).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const loadError = statusError ? "The policy status RPC is unavailable. Check whether migration 013 is installed and verify the active Super Admin profile." : status ? null : "The hosted policy status did not match the required configuration format.";
  const accountCounts = {
    cash: accounts.filter((account) => account.account_type === "cash").length,
    bank: accounts.filter((account) => account.account_type === "bank").length,
    upi: upiCount ?? 0,
  };

  return <PageContainer><ContentColumn>
    <PageHeader title="Business Policies" current="Business Policies" description="Versioned owner-controlled pricing, advance, payment, discount and cancellation rules." />
    <PolicyStatusPanel initialStatus={status} loadError={loadError} accountCounts={accountCounts} />
    {policy ? <FormSection title={`Current policy · Version ${policy.version}`} description={`Financial settings are protected by owner authorization and every change is recorded as a new immutable version. Updated by ${policy.updated_by ? "Super Admin" : "Initial system policy"} on ${formatDate(policy.updated_at)} at ${formatTime(policy.updated_at)} IST.`}>
      <BusinessPolicyForm policy={policy} />
    </FormSection> : null}
    <FormSection title="Policy history" description="Prior versions remain available for audit and confirmed bookings preserve their original snapshot.">
      {history?.length ? <ol className="policy-history-list">{history.map((item) => <li key={item.version}><strong>Version {item.version}</strong> · effective {formatDate(item.effective_at)} · updated {formatDate(item.updated_at)} at {formatTime(item.updated_at)} IST · {item.updated_by ? "Super Admin" : "Initial system policy"}</li>)}</ol> : <p>Policy history is unavailable until the Phase 3.12 migration is installed.</p>}
    </FormSection>
  </ContentColumn></PageContainer>;
}
