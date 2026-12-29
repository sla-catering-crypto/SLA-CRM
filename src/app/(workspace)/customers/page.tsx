import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { NewRecordButton } from "@/components/new-record-button";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { CustomerSearch } from "@/features/customers/customer-search";
import { CustomerPagination } from "@/features/customers/customer-pagination";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

type CustomerSearchRow = {
  id: string;
  customer_code: string;
  full_name: string;
  mobile: string;
  normalized_mobile: string;
  created_at: string;
  total_count: number;
};

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; sort?: string }> }) {
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 120);
  const parsedPage = Number.parseInt(params.page ?? "1", 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 10000) : 1;
  const sort = params.sort === "recent" || params.sort === "code" ? params.sort : "name";
  const pageSize = 25;
  const { supabase, user } = await requireOwner();
  const { data, error } = await supabase.rpc("search_customers", { p_query: query, p_limit: pageSize, p_offset: (page - 1) * pageSize, p_sort: sort });
  const rows = (data ?? []) as CustomerSearchRow[];
  const total = Number(rows[0]?.total_count ?? 0);
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const tableRows = rows.map((customer) => ({
    id: customer.id,
    searchText: `${customer.customer_code} ${customer.full_name} ${customer.mobile} ${customer.normalized_mobile}`,
    cells: [
      <Link key={`${customer.id}-name`} href={`/customers/${customer.id}`}>{customer.full_name}</Link>,
      customer.customer_code,
      customer.mobile,
      <Link key={`${customer.id}-booking`} href={`/bookings/new?customer=${customer.id}`}>New booking</Link>,
      <RecordActionsMenu key={`${customer.id}-record-actions`} entityType="customer" entityId={customer.id} label="customer" viewHref={`/customers/${customer.id}`} editHref={`/customers/${customer.id}/edit`} archiveEligible={false} userEmail={user.email ?? undefined} />,
    ],
  }));

  return <PageContainer className="customer-page">
    <div className="booking-page__column">
      <PageHeader title="Customers" current="Customers" description="Find repeat customers, review their bookings and start a new event." actions={<NewRecordButton href="/customers/new" label="New customer" />} />
      {error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Customers unavailable" subtitle="Customer records could not be loaded. Check the connection and try again." /> : null}
      <CustomerSearch initialQuery={query} initialSort={sort} />
      {total === 0 && !error ? <div className="empty-state"><h2>{query ? "No matching customers" : "No customers yet"}</h2><p>{query ? "Try a name, phone number or customer code." : "Add your first customer to create a catering booking."}</p><NewRecordButton href="/customers/new" label="New customer" /></div> : null}
      {total > 0 ? <>
        <p aria-live="polite">{total} customer{total === 1 ? "" : "s"}{query ? ` matching “${query}”` : ""}</p>
        <ResponsiveDataTable label="Customers" headers={["Customer", "Customer code", "Mobile", "Quick action", "Record actions"]} rows={tableRows} priorityColumns={[0, 2, 4]} recordType="customer" bulkActions={["archive", "remove"]} userEmail={user.email ?? undefined} />
        {maxPage > 1 ? <CustomerPagination page={page} pageSize={pageSize} total={total} query={query} sort={sort} /> : null}
      </> : null}
    </div>
  </PageContainer>;
}
