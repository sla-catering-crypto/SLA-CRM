import { randomUUID } from "node:crypto";
import { CustomerForm } from "@/features/customers/customer-form";
import { requireOwner } from "@/lib/auth/owner";

type CustomerRow = { id: string; customer_code: string; full_name: string; mobile: string; normalized_mobile: string };

export default async function NewCustomerPage() {
  const { supabase } = await requireOwner();
  const { data } = await supabase.rpc("search_customers", { p_query: "", p_limit: 100, p_offset: 0, p_sort: "name" });
  const existingCustomers = ((data ?? []) as CustomerRow[]).map((customer) => ({ id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile, normalizedMobile: customer.normalized_mobile }));
  return <CustomerForm mode="create" requestId={randomUUID()} existingCustomers={existingCustomers} initialValues={{ fullName: "", mobile: "", alternateMobile: "", address: "", notes: "" }} />;
}
