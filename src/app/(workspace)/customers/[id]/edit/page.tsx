import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { CustomerForm } from "@/features/customers/customer-form";
import { requireOwner } from "@/lib/auth/owner";

type CustomerRow = { id: string; customer_code: string; full_name: string; mobile: string; normalized_mobile: string };

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireOwner();
  const [{ data }, { data: customerRows }] = await Promise.all([
    supabase.from("customers").select("id, full_name, mobile, alternate_mobile, address, notes, revision, archived_at").eq("id", id).maybeSingle(),
    supabase.rpc("search_customers", { p_query: "", p_limit: 100, p_offset: 0, p_sort: "name" }),
  ]);
  if (!data || data.archived_at) notFound();
  const existingCustomers = ((customerRows ?? []) as CustomerRow[]).map((customer) => ({ id: customer.id, customerCode: customer.customer_code, fullName: customer.full_name, mobile: customer.mobile, normalizedMobile: customer.normalized_mobile }));
  return <CustomerForm mode="edit" customerId={data.id} revision={data.revision} requestId={randomUUID()} existingCustomers={existingCustomers} initialValues={{
    fullName: data.full_name, mobile: data.mobile, alternateMobile: data.alternate_mobile ?? "", address: data.address, notes: data.notes,
  }} />;
}
