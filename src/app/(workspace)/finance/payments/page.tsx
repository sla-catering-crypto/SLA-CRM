import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";

export default async function FinancePaymentsPage() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.from("money_movements").select("id,transaction_code,booking_id,movement_type,amount,payment_method,transaction_date,reference_number,original_transaction_id").in("movement_type", ["customer_advance", "customer_payment", "refund", "reversal"]).order("transaction_date", { ascending: false }).limit(5000);
  const rows: ResponsiveTableRow[] = (data ?? []).map((movement) => ({ id: movement.id, cells: [<Link key={movement.id} href={`/finance/transactions/${movement.id}`}>{movement.transaction_code}</Link>, movement.booking_id ? <Link key={`${movement.id}-booking`} href={`/bookings/${movement.booking_id}`}>{movement.booking_id}</Link> : "—", formatDate(movement.transaction_date), movement.movement_type.replaceAll("_", " "), formatINR(movement.amount), movement.payment_method, movement.reference_number || "—"] }));
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Customer payments" current="Customer Payments" description="Customer advances, collections and refunds reuse the booking payment workflow and shared movement ledger." actions={<Link href="/bookings" className="cds--btn cds--btn--tertiary">Open bookings</Link>} />
    {error ? <p>Customer payment history is unavailable. Verify Phase 3.13 migration and owner read access.</p> : rows.length ? <ResponsiveDataTable label="Customer payments" headers={["Transaction", "Booking", "Date", "Type", "Amount", "Method", "Reference"]} rows={rows} pageSize={25} searchable monetaryColumns={[4]} /> : <div className="empty-state"><h2>No customer payments</h2><p>Record a payment from its booking detail page.</p></div>}
  </div></PageContainer>;
}
