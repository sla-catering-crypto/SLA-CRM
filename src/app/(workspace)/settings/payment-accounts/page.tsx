import { InlineNotification } from "@carbon/react";
import { ContentColumn, PageContainer, PageHeader } from "@/components/page-layout";
import { PaymentAccountsManager } from "@/features/settings/payment-accounts-manager";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";

export default async function PaymentAccountsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const params = await searchParams;
  const initialTab = params.tab === "bank" || params.tab === "upi" ? params.tab : "cash";
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.rpc("get_payment_accounts");
  const parsed = error ? null : paymentAccountListSchema.safeParse(data);
  const accounts = parsed && parsed.success ? parsed.data : null;
  return <PageContainer><ContentColumn>
    <PageHeader title="Payment Accounts" current="Payment Accounts" description="Manage Cash, Bank and UPI receiving details. UPI receipts are recorded against their linked bank account." />
    {!accounts ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Payment account setup is unavailable" subtitle="Apply and verify the Phase 3.13 migration, then refresh this page. Existing account records are preserved." /> : null}
    <PaymentAccountsManager initialAccounts={accounts} initialTab={initialTab} />
  </ContentColumn></PageContainer>;
}
