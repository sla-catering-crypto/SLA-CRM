import { randomUUID } from "node:crypto";
import { z } from "zod";
import { BookingForm } from "@/features/bookings/booking-form";
import { requireOwner } from "@/lib/auth/owner";
import { parseBusinessPolicyStatus, receivingAccountSchema, upiPaymentAccountSchema } from "@/features/settings/policy-types";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";

type CustomerRow = { id: string; customer_code: string; full_name: string; mobile: string; alternate_mobile: string | null; address: string };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ customer?: string; intent?: string }> }) {
  const params = await searchParams;
  const { user, supabase } = await requireOwner();
  const selectedCustomerId = z.string().uuid().safeParse(params.customer).success ? params.customer : "";
  const [{ data }, { data: rawStatus, error: statusError }, { data: rawPaymentAccounts, error: accountError }] = await Promise.all([
    supabase.rpc("search_customers", { p_query: "", p_limit: 100, p_offset: 0, p_sort: "name" }),
    supabase.rpc("get_business_policy_status"),
    supabase.rpc("get_payment_accounts"),
  ]);
  const customerOptions = ((data ?? []) as CustomerRow[]).map((customer) => ({
    id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile, address: customer.address,
  }));
  if (selectedCustomerId && !customerOptions.some((customer) => customer.id === selectedCustomerId)) {
    const { data: selected } = await supabase.from("customers")
      .select("id, customer_code, full_name, mobile, alternate_mobile, address")
      .eq("id", selectedCustomerId).is("archived_at", null).maybeSingle();
    if (selected) customerOptions.unshift({
      id: selected.id, customerCode: selected.customer_code, fullName: selected.full_name,
      mobile: selected.mobile, alternateMobile: selected.alternate_mobile, address: selected.address,
    });
  }
  const initialCustomerId = selectedCustomerId && customerOptions.some((customer) => customer.id === selectedCustomerId) ? selectedCustomerId : "";
  const status = statusError ? null : parseBusinessPolicyStatus(rawStatus);
  const policy = status?.policy ?? null;
  const parsedPaymentAccounts = accountError ? null : paymentAccountListSchema.safeParse(rawPaymentAccounts);
  const accounts = (parsedPaymentAccounts?.success ? parsedPaymentAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const upiAccounts = (parsedPaymentAccounts?.success ? parsedPaymentAccounts.data.upi_accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = upiPaymentAccountSchema.safeParse(account);
    return parsed.success ? [parsed.data] : [];
  });
  const policyLoadError = statusError ? "Policy status could not be checked. Open Settings → Business Policies to inspect the hosted setup." : !status ? "Policy status could not be verified. Refresh it in Settings → Business Policies." : null;
  const accountLoadError = accountError || !parsedPaymentAccounts?.success ? "Payment accounts are not available. Open Settings → Payment Accounts to check setup." : null;
  return <BookingForm identityKey={user.id} customerOptions={customerOptions} initialCustomerId={initialCustomerId} requestId={randomUUID()} quotationIntent={params.intent === "quotation"} policy={policy} policyStatus={status} policyLoadError={policyLoadError} accounts={accounts} upiAccounts={upiAccounts} accountLoadError={accountLoadError} />;
}
