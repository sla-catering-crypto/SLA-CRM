import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { formatDate, formatINR } from "@/lib/format/india";
import { requireOwner } from "@/lib/auth/owner";

type SearchParams = { from?: string; to?: string; accountId?: string; paymentMethod?: string; movementType?: string; customerId?: string; supplierId?: string; bookingId?: string; minAmount?: string; maxAmount?: string };
type Movement = { id: string; transaction_code: string; booking_id: string | null; account_id: string; movement_type: string; amount: string; payment_method: string; transaction_date: string; transaction_time: string | null; reference_number: string; original_transaction_id: string | null; expense_id: string | null; supplier_id: string | null; counterparty_name: string; created_by: string; transfer_group_id: string | null };
const isoDate = (value: string | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
const moneyFilter = (value: string | undefined) => value && /^\d{1,14}(?:\.\d{1,2})?$/.test(value) ? new Decimal(value) : null;
const chunksOf = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const { supabase } = await requireOwner();
  const movements: Movement[] = [];
  let movementError = false;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("money_movements")
      .select("id,transaction_code,booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,original_transaction_id,expense_id,supplier_id,counterparty_name,created_by,transfer_group_id")
      .order("transaction_date", { ascending: false }).order("id", { ascending: false }).range(from, from + 999);
    if (error) { movementError = true; break; }
    const page = (data ?? []) as Movement[];
    movements.push(...page);
    if (page.length < 1000) break;
  }
  const bookingIds = [...new Set(movements.map((row) => row.booking_id).filter((id): id is string => Boolean(id)))];
  const supplierIds = [...new Set(movements.map((row) => row.supplier_id).filter((id): id is string => Boolean(id)))];
  const actorIds = [...new Set(movements.map((row) => row.created_by).filter(Boolean))];
  const [bookingResults, supplierResults, profileResults, accountResult] = await Promise.all([
    Promise.all(chunksOf(bookingIds, 300).map((ids) => supabase.from("bookings").select("id,booking_code,customer_id").in("id", ids))),
    Promise.all(chunksOf(supplierIds, 300).map((ids) => supabase.from("suppliers").select("id,supplier_code,shop_name").in("id", ids))),
    Promise.all(chunksOf(actorIds, 300).map((ids) => supabase.from("profiles").select("id,display_name").in("id", ids))),
    supabase.rpc("get_payment_accounts"),
  ]);
  const bookingRows = bookingResults.flatMap((result) => result.data ?? []);
  const supplierRows = supplierResults.flatMap((result) => result.data ?? []);
  const profileRows = profileResults.flatMap((result) => result.data ?? []);
  const customerIds = [...new Set(bookingRows.map((booking) => booking.customer_id).filter(Boolean))];
  const customerResults = await Promise.all(chunksOf(customerIds, 300).map((ids) => supabase.from("customers").select("id,full_name").in("id", ids)));
  const customerRows = customerResults.flatMap((result) => result.data ?? []);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsedAccounts?.success ? parsedAccounts.data.accounts : [];
  const bookingById = new Map(bookingRows.map((row) => [row.id, row]));
  const supplierById = new Map(supplierRows.map((row) => [row.id, row]));
  const customerById = new Map(customerRows.map((row) => [row.id, row]));
  const profileById = new Map(profileRows.map((row) => [row.id, row]));
  const movementById = new Map(movements.map((row) => [row.id, row]));
  const reversedIds = new Set(movements.filter((row) => row.movement_type === "reversal" && row.original_transaction_id).map((row) => row.original_transaction_id));
  const signedAmount = (row: Movement): Decimal => {
    if (["opening_balance", "customer_advance", "customer_payment", "owner_contribution", "other_income", "internal_transfer_in"].includes(row.movement_type)) return new Decimal(row.amount);
    if (["staff_salary_payment", "refund", "supplier_payment", "owner_withdrawal", "other_expense", "internal_transfer_out"].includes(row.movement_type)) return new Decimal(row.amount).negated();
    if (row.movement_type === "reversal") {
      const original = row.original_transaction_id ? movementById.get(row.original_transaction_id) : undefined;
      if (!original) return new Decimal(0);
      return signedAmount(original).negated();
    }
    return new Decimal(0);
  };
  const minAmount = moneyFilter(query.minAmount);
  const maxAmount = moneyFilter(query.maxAmount);
  const values = movements.filter((row) => {
    if (isoDate(query.from) && row.transaction_date < query.from!) return false;
    if (isoDate(query.to) && row.transaction_date > query.to!) return false;
    if (query.accountId && row.account_id !== query.accountId) return false;
    if (query.paymentMethod && row.payment_method !== query.paymentMethod) return false;
    if (query.movementType && row.movement_type !== query.movementType) return false;
    if (query.bookingId && row.booking_id !== query.bookingId) return false;
    const booking = row.booking_id ? bookingById.get(row.booking_id) : undefined;
    if (query.customerId && booking?.customer_id !== query.customerId) return false;
    if (query.supplierId && row.supplier_id !== query.supplierId) return false;
    const amount = new Decimal(row.amount);
    if (minAmount && amount.lt(minAmount)) return false;
    if (maxAmount && amount.gt(maxAmount)) return false;
    return true;
  });
  const names = (row: Movement) => {
    const booking = row.booking_id ? bookingById.get(row.booking_id) : undefined;
    const customer = booking?.customer_id ? customerById.get(booking.customer_id) : undefined;
    const supplier = row.supplier_id ? supplierById.get(row.supplier_id) : undefined;
    return { booking, customer, supplier };
  };
  const rows: ResponsiveTableRow[] = values.map((movement) => {
    const { booking, customer, supplier } = names(movement);
    const signed = signedAmount(movement);
    const amount = new Decimal(movement.amount);
    const reversed = reversedIds.has(movement.id);
    const status = movement.movement_type === "reversal" ? "Reversal" : reversed ? "Reversed" : movement.transfer_group_id ? "Paired transfer" : "Posted";
    return { id: movement.id, searchText: `${movement.transaction_code} ${movement.movement_type} ${customer?.full_name ?? ""} ${supplier?.shop_name ?? movement.counterparty_name} ${booking?.booking_code ?? ""} ${movement.reference_number} ${movement.payment_method}`,
      cells: [<Link key={movement.id} href={`/finance/transactions/${movement.id}`}>{movement.transaction_code}</Link>, `${formatDate(movement.transaction_date)}${movement.transaction_time ? ` ${movement.transaction_time}` : ""}`, movement.movement_type.replaceAll("_", " "), (customer?.full_name ?? supplier?.shop_name ?? movement.counterparty_name) || "—", booking ? <Link key={`booking-${movement.id}`} href={`/bookings/${booking.id}`}>{booking.booking_code}</Link> : "—", movement.payment_method, accounts.find((account) => account.id === movement.account_id)?.account_name ?? "Account unavailable", signed.gt(0) ? formatINR(amount.toFixed(2)) : "—", signed.lt(0) ? formatINR(amount.toFixed(2)) : "—", profileById.get(movement.created_by)?.display_name ?? "—", status] };
  });
  const allBookings = [...bookingById.values()];
  const allCustomers = [...customerById.values()];
  const allSuppliers = [...supplierById.values()];
  const lookupError = Boolean(bookingResults.some((result) => result.error) || supplierResults.some((result) => result.error) || customerResults.some((result) => result.error) || profileResults.some((result) => result.error) || accountResult.error || !parsedAccounts?.success);
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Transactions" current="Transactions" description="Append-only money movements from customer receipts, expenses, wages, owner transactions and account transfers." />
    {movementError || lookupError ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Transaction history may be incomplete" subtitle="Verify Phase 5 migration and owner read policies. Missing references are shown as unavailable." /> : null}
    <form className="finance-filter-form finance-transaction-filters" method="get" aria-label="Filter transactions">
      <label htmlFor="transaction-from">From date</label><input className="cds--text-input" id="transaction-from" name="from" type="date" defaultValue={query.from ?? ""} />
      <label htmlFor="transaction-to">To date</label><input className="cds--text-input" id="transaction-to" name="to" type="date" defaultValue={query.to ?? ""} />
      <label htmlFor="transaction-account">Account</label><select className="cds--select-input" id="transaction-account" name="accountId" defaultValue={query.accountId ?? ""}><option value="">All accounts</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.account_name}</option>)}</select>
      <label htmlFor="transaction-method">Payment method</label><select className="cds--select-input" id="transaction-method" name="paymentMethod" defaultValue={query.paymentMethod ?? ""}><option value="">All methods</option>{[...new Set(movements.map((row) => row.payment_method))].sort().map((method) => <option key={method} value={method}>{method.replaceAll("_", " ")}</option>)}</select>
      <label htmlFor="transaction-type">Transaction type</label><select className="cds--select-input" id="transaction-type" name="movementType" defaultValue={query.movementType ?? ""}><option value="">All types</option>{[...new Set(movements.map((row) => row.movement_type))].sort().map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select>
      <label htmlFor="transaction-customer">Customer</label><select className="cds--select-input" id="transaction-customer" name="customerId" defaultValue={query.customerId ?? ""}><option value="">All customers</option>{allCustomers.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name}</option>)}</select>
      <label htmlFor="transaction-supplier">Supplier</label><select className="cds--select-input" id="transaction-supplier" name="supplierId" defaultValue={query.supplierId ?? ""}><option value="">All suppliers</option>{allSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.shop_name}</option>)}</select>
      <label htmlFor="transaction-booking">Booking</label><select className="cds--select-input" id="transaction-booking" name="bookingId" defaultValue={query.bookingId ?? ""}><option value="">All bookings</option>{allBookings.map((booking) => <option key={booking.id} value={booking.id}>{booking.booking_code}</option>)}</select>
      <label htmlFor="transaction-min">Minimum amount</label><input className="cds--text-input" id="transaction-min" name="minAmount" inputMode="decimal" defaultValue={query.minAmount ?? ""} />
      <label htmlFor="transaction-max">Maximum amount</label><input className="cds--text-input" id="transaction-max" name="maxAmount" inputMode="decimal" defaultValue={query.maxAmount ?? ""} />
      <button className="cds--btn cds--btn--secondary" type="submit">Apply filters</button><Link className="cds--btn cds--btn--tertiary" href="/finance/transactions">Clear</Link>
    </form>
    {movementError ? null : rows.length ? <ResponsiveDataTable label="Finance transactions" headers={["Transaction ID", "Date and time", "Transaction type", "Customer or supplier", "Related booking", "Payment method", "Account", "Incoming", "Outgoing", "Recorded by", "Status"]} rows={rows} searchable pageSize={25} monetaryColumns={[7, 8]} priorityColumns={[0, 2]} /> : <div className="empty-state"><h2>No movements match</h2><p>Adjust filters or clear them to view the full ledger.</p></div>}
  </div></PageContainer>;
}
