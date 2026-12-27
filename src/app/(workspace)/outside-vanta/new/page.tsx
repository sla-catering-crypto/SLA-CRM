import { randomUUID } from "node:crypto";
import { BookingForm } from "@/features/bookings/booking-form";
import { parseBusinessPolicyStatus, receivingAccountSchema, upiPaymentAccountSchema } from "@/features/settings/policy-types";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { requireOwner } from "@/lib/auth/owner";

type CustomerRow = { id: string; customer_code: string; full_name: string; mobile: string; alternate_mobile: string | null; address: string };

export default async function NewOutsideVantaPage() {
  const { user, supabase } = await requireOwner();
  const [customerResult, policyResult, accountResult, phase4Result] = await Promise.all([
    supabase.rpc("search_customers", { p_query: "", p_limit: 100, p_offset: 0, p_sort: "name" }),
    supabase.rpc("get_business_policy_status"),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_phase4_readiness"),
  ]);
  const customerOptions = ((customerResult.data ?? []) as CustomerRow[]).map((customer) => ({
    id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile, address: customer.address,
  }));
  const status = policyResult.error ? null : parseBusinessPolicyStatus(policyResult.data);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = (parsedAccounts?.success ? parsedAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : [];
  });
  const upiAccounts = (parsedAccounts?.success ? parsedAccounts.data.upi_accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = upiPaymentAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : [];
  });
  const ready = typeof phase4Result.data === "object" && phase4Result.data !== null && "transactions_available" in phase4Result.data
    && phase4Result.data.transactions_available === true;
  return <BookingForm
    identityKey={user.id}
    customerOptions={customerOptions}
    requestId={randomUUID()}
    bookingType="outside_vanta"
    phase4PostingReady={ready}
    policy={status?.verification_status === "verified" ? status.policy : null}
    policyStatus={status}
    policyLoadError={policyResult.error ? "Policy verification is unavailable. Apply and verify the reviewed Phase 3 migrations." : status ? null : "Policy status could not be verified."}
    accounts={accounts}
    upiAccounts={upiAccounts}
    accountLoadError={accountResult.error || !parsedAccounts?.success ? "Payment accounts are unavailable. Check hosted account setup." : null}
  />;
}
