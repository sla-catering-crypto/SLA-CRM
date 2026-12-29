import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { QueryPagination } from "@/components/query-pagination";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { formatDate, formatINR } from "@/lib/format/india";
import { requireOwner } from "@/lib/auth/owner";
import { headers } from "next/headers";
import { recordServerPerformance, startServerTimer } from "@/lib/performance/supabase-fetch";

type SearchParams = {
  page?: string; from?: string; to?: string; accountId?: string; paymentMethod?: string;
  movementType?: string; customer?: string; supplier?: string; booking?: string;
  minAmount?: string; maxAmount?: string; q?: string;
};
type Movement = {
  id: string; transaction_code: string; booking_id: string | null; account_id: string;
  movement_type: string; amount: string; payment_method: string; transaction_date: string;
  transaction_time: string | null; reference_number: string; original_transaction_id: string | null;
  expense_id: string | null; supplier_id: string | null; counterparty_name: string;
  created_by: string; transfer_group_id: string | null;
};

const pageSize = 25;
const movementTypes = ["customer_advance", "customer_payment", "refund", "reversal", "opening_balance", "staff_salary_payment", "supplier_payment", "owner_contribution", "owner_withdrawal", "internal_transfer_in", "internal_transfer_out", "other_income", "other_expense"];
const paymentMethods = ["cash", "upi", "bank_transfer"];
const cleanSearch = (value: string | undefined) => (value ?? "").replace(/[^\p{L}\p{N} -]/gu, " ").trim().replace(/\s+/g, " ").slice(0, 80);
const positivePage = (value: string | undefined) => {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 10000) : 1;
};
const validDate = (value: string | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
const moneyFilter = (value: string | undefined) => value && /^\d{1,14}(?:\.\d{1,2})?$/.test(value) ? new Decimal(value) : null;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const routeStartedAt = startServerTimer();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  const params = await searchParams;
  const page = positivePage(params.page);
  const q = cleanSearch(params.q);
  const customerQuery = cleanSearch(params.customer);
  const supplierQuery = cleanSearch(params.supplier);
  const bookingQuery = cleanSearch(params.booking);
  const { supabase } = await requireOwner();
  let databaseRequests = 1;
  if (bookingQuery) databaseRequests += 1;
  if (customerQuery) databaseRequests += 1;
  if (supplierQuery) databaseRequests += 1;

  // Resolve optional name filters to owner-visible IDs. These small lookups run
  // only when that filter is submitted; the unfiltered ledger has no lookup waterfall.
  const [accountResult, bookingMatchResult, customerMatchResult, supplierMatchResult] = await Promise.all([
    supabase.rpc("get_payment_accounts"),
    bookingQuery ? supabase.from("bookings").select("id").ilike("booking_code", `%${bookingQuery}%`).limit(500) : Promise.resolve({ data: [], error: null }),
    customerQuery ? supabase.from("customers").select("id").or(`full_name.ilike.%${customerQuery}%,mobile.ilike.%${customerQuery}%,customer_code.ilike.%${customerQuery}%`).limit(500) : Promise.resolve({ data: [], error: null }),
    supplierQuery ? supabase.from("suppliers").select("id").or(`shop_name.ilike.%${supplierQuery}%,supplier_code.ilike.%${supplierQuery}%`).limit(500) : Promise.resolve({ data: [], error: null }),
  ]);
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = parsedAccounts?.success ? parsedAccounts.data.accounts : [];
  const accountById = new Map(accounts.map((account) => [account.id, account.account_name]));
  const bookingMatches = (bookingMatchResult.data ?? []).map((row) => row.id);
  const customerMatches = (customerMatchResult.data ?? []).map((row) => row.id);
  const supplierMatches = (supplierMatchResult.data ?? []).map((row) => row.id);

  let customerBookingMatches: string[] = [];
  let customerBookingError = false;
  if (customerQuery && customerMatches.length) {
    databaseRequests += 1;
    const result = await supabase.from("bookings").select("id").in("customer_id", customerMatches).limit(1000);
    customerBookingMatches = (result.data ?? []).map((row) => row.id);
    customerBookingError = Boolean(result.error);
  }

  const bookingFilterIds = bookingQuery && customerQuery
    ? bookingMatches.filter((id) => customerBookingMatches.includes(id))
    : bookingQuery ? bookingMatches : customerQuery ? customerBookingMatches : [];
  const noFilterMatches = (bookingQuery && !bookingFilterIds.length) || (customerQuery && !customerBookingMatches.length) || (supplierQuery && !supplierMatches.length);
  const requestedAccountId = params.accountId && accounts.some((account) => account.id === params.accountId) ? params.accountId : "";
  const invalidAccountFilter = Boolean(params.accountId && !requestedAccountId);
  const movementType = movementTypes.includes(params.movementType ?? "") ? params.movementType : "";
  const paymentMethod = paymentMethods.includes(params.paymentMethod ?? "") ? params.paymentMethod : "";
  const minAmount = moneyFilter(params.minAmount);
  const maxAmount = moneyFilter(params.maxAmount);

  let movementResult: { data: Movement[] | null; error: { message: string } | null; count: number | null };
  if (noFilterMatches || invalidAccountFilter || customerBookingError) {
    movementResult = { data: [], error: null, count: 0 };
  } else {
    databaseRequests += 1;
    let query = supabase.from("money_movements")
      .select("id,transaction_code,booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,original_transaction_id,expense_id,supplier_id,counterparty_name,created_by,transfer_group_id", { count: "exact" })
      .order("transaction_date", { ascending: false }).order("id", { ascending: false });
    if (validDate(params.from)) query = query.gte("transaction_date", params.from!);
    if (validDate(params.to)) query = query.lte("transaction_date", params.to!);
    if (requestedAccountId) query = query.eq("account_id", requestedAccountId);
    if (paymentMethod) query = query.eq("payment_method", paymentMethod);
    if (movementType) query = query.eq("movement_type", movementType);
    if (bookingQuery || customerQuery) query = query.in("booking_id", bookingFilterIds);
    if (supplierQuery) query = query.in("supplier_id", supplierMatches);
    if (minAmount) query = query.gte("amount", minAmount.toFixed(2));
    if (maxAmount) query = query.lte("amount", maxAmount.toFixed(2));
    if (q) query = query.or(`transaction_code.ilike.%${q}%,counterparty_name.ilike.%${q}%,reference_number.ilike.%${q}%`);
    movementResult = await query.range((page - 1) * pageSize, page * pageSize - 1) as typeof movementResult;
  }

  const movements = (movementResult.data ?? []) as Movement[];
  const movementIds = movements.map((movement) => movement.id);
  const bookingIds = [...new Set(movements.map((row) => row.booking_id).filter((id): id is string => Boolean(id)))];
  const supplierIds = [...new Set(movements.map((row) => row.supplier_id).filter((id): id is string => Boolean(id)))];
  const actorIds = [...new Set(movements.map((row) => row.created_by).filter(Boolean))];
  const originalIds = [...new Set(movements.filter((row) => row.movement_type === "reversal" && row.original_transaction_id).map((row) => row.original_transaction_id!))];
  const [bookingResult, supplierResult, profileResult, originalResult, reversedResult] = await Promise.all([
    bookingIds.length ? supabase.from("bookings").select("id,booking_code,customer_id").in("id", bookingIds) : Promise.resolve({ data: [], error: null }),
    supplierIds.length ? supabase.from("suppliers").select("id,shop_name").in("id", supplierIds) : Promise.resolve({ data: [], error: null }),
    actorIds.length ? supabase.from("profiles").select("id,display_name").in("id", actorIds) : Promise.resolve({ data: [], error: null }),
    originalIds.length ? supabase.from("money_movements").select("id,movement_type,amount").in("id", originalIds) : Promise.resolve({ data: [], error: null }),
    movementIds.length ? supabase.from("money_movements").select("original_transaction_id").eq("movement_type", "reversal").in("original_transaction_id", movementIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (bookingIds.length) databaseRequests += 1;
  if (supplierIds.length) databaseRequests += 1;
  if (actorIds.length) databaseRequests += 1;
  if (originalIds.length) databaseRequests += 1;
  if (movementIds.length) databaseRequests += 1;
  const bookingRows = bookingResult.data ?? [];
  const customerIds = [...new Set(bookingRows.map((booking) => booking.customer_id).filter(Boolean))];
  const customerResult = customerIds.length ? await supabase.from("customers").select("id,full_name").in("id", customerIds) : { data: [], error: null };
  if (customerIds.length) databaseRequests += 1;
  const bookingById = new Map(bookingRows.map((row) => [row.id, row]));
  const supplierById = new Map((supplierResult.data ?? []).map((row) => [row.id, row]));
  const customerById = new Map((customerResult.data ?? []).map((row) => [row.id, row]));
  const profileById = new Map((profileResult.data ?? []).map((row) => [row.id, row]));
  const movementById = new Map(movements.map((row) => [row.id, row]));
  for (const original of originalResult.data ?? []) movementById.set(original.id, original as Movement);
  const reversedIds = new Set((reversedResult.data ?? []).map((row) => row.original_transaction_id).filter(Boolean));

  const signedAmount = (row: Movement): Decimal => {
    if (["opening_balance", "customer_advance", "customer_payment", "owner_contribution", "other_income", "internal_transfer_in"].includes(row.movement_type)) return new Decimal(row.amount);
    if (["staff_salary_payment", "refund", "supplier_payment", "owner_withdrawal", "other_expense", "internal_transfer_out"].includes(row.movement_type)) return new Decimal(row.amount).negated();
    if (row.movement_type === "reversal") {
      const original = row.original_transaction_id ? movementById.get(row.original_transaction_id) : undefined;
      if (!original) return new Decimal(0);
      const originalSign = signedAmount(original as Movement);
      return originalSign.negated();
    }
    return new Decimal(0);
  };
  const rows: ResponsiveTableRow[] = movements.map((movement) => {
    const booking = movement.booking_id ? bookingById.get(movement.booking_id) : undefined;
    const customer = booking?.customer_id ? customerById.get(booking.customer_id) : undefined;
    const supplier = movement.supplier_id ? supplierById.get(movement.supplier_id) : undefined;
    const signed = signedAmount(movement);
    const amount = new Decimal(movement.amount);
    const reversed = reversedIds.has(movement.id);
    const status = movement.movement_type === "reversal" ? "Reversal" : reversed ? "Reversed" : movement.transfer_group_id ? "Paired transfer" : "Posted";
    return { id: movement.id, cells: [
      <Link key={movement.id} href={`/finance/transactions/${movement.id}`}>{movement.transaction_code}</Link>,
      `${formatDate(movement.transaction_date)}${movement.transaction_time ? ` ${movement.transaction_time}` : ""}`,
      movement.movement_type.replaceAll("_", " "),
      (customer?.full_name ?? supplier?.shop_name ?? movement.counterparty_name) || "—",
      booking ? <Link key={`booking-${movement.id}`} href={`/bookings/${booking.id}`}>{booking.booking_code}</Link> : "—",
      movement.payment_method,
      accountById.get(movement.account_id) ?? "Account unavailable",
      signed.gt(0) ? formatINR(amount.toFixed(2)) : "—",
      signed.lt(0) ? formatINR(amount.toFixed(2)) : "—",
      profileById.get(movement.created_by)?.display_name ?? "—",
      status,
    ] };
  });
  const total = movementResult.count ?? 0;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const lookupError = Boolean(bookingMatchResult.error || customerMatchResult.error || supplierMatchResult.error || customerBookingError
    || accountResult.error || !parsedAccounts?.success || bookingResult.error || supplierResult.error || customerResult.error || profileResult.error || originalResult.error || reversedResult.error);
  recordServerPerformance("finance.transactions.route", routeStartedAt, { database_requests: databaseRequests, returned_rows: movements.length }, correlationId);

  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Transactions" current="Transactions" description="Append-only money movements from customer receipts, expenses, wages, owner transactions and account transfers." />
    {movementResult.error || lookupError ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Transaction history may be incomplete" subtitle="Verify Phase 5 migration and owner read policies. Missing references are shown as unavailable." /> : null}
    <form className="finance-filter-form finance-transaction-filters" method="get" aria-label="Filter transactions">
      <div className="filter-field"><label htmlFor="transaction-search">Search reference or counterparty</label><input className="cds--text-input" id="transaction-search" name="q" defaultValue={q} /></div>
      <div className="filter-field"><label htmlFor="transaction-from">From date</label><input className="cds--text-input" id="transaction-from" name="from" type="date" defaultValue={params.from ?? ""} /></div>
      <div className="filter-field"><label htmlFor="transaction-to">To date</label><input className="cds--text-input" id="transaction-to" name="to" type="date" defaultValue={params.to ?? ""} /></div>
      <div className="filter-field"><label htmlFor="transaction-account">Account</label><select className="cds--select-input" id="transaction-account" name="accountId" defaultValue={requestedAccountId}><option value="">All accounts</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.account_name}</option>)}</select></div>
      <div className="filter-field"><label htmlFor="transaction-method">Payment method</label><select className="cds--select-input" id="transaction-method" name="paymentMethod" defaultValue={paymentMethod}><option value="">All methods</option>{paymentMethods.map((method) => <option key={method} value={method}>{method.replaceAll("_", " ")}</option>)}</select></div>
      <div className="filter-field"><label htmlFor="transaction-type">Transaction type</label><select className="cds--select-input" id="transaction-type" name="movementType" defaultValue={movementType}><option value="">All types</option>{movementTypes.map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></div>
      <div className="filter-field"><label htmlFor="transaction-customer">Customer name, mobile or code</label><input className="cds--text-input" id="transaction-customer" name="customer" defaultValue={customerQuery} /></div>
      <div className="filter-field"><label htmlFor="transaction-supplier">Supplier name or code</label><input className="cds--text-input" id="transaction-supplier" name="supplier" defaultValue={supplierQuery} /></div>
      <div className="filter-field"><label htmlFor="transaction-booking">Booking code</label><input className="cds--text-input" id="transaction-booking" name="booking" defaultValue={bookingQuery} /></div>
      <div className="filter-field"><label htmlFor="transaction-min">Minimum amount</label><input className="cds--text-input" id="transaction-min" name="minAmount" inputMode="decimal" defaultValue={params.minAmount ?? ""} /></div>
      <div className="filter-field"><label htmlFor="transaction-max">Maximum amount</label><input className="cds--text-input" id="transaction-max" name="maxAmount" inputMode="decimal" defaultValue={params.maxAmount ?? ""} /></div>
      <button className="cds--btn cds--btn--secondary" type="submit">Apply filters</button><Link className="cds--btn cds--btn--tertiary" href="/finance/transactions">Clear</Link>
    </form>
    {movementResult.error ? null : rows.length ? <>
      <p aria-live="polite">{total} transaction{total === 1 ? "" : "s"} in this result</p>
      <ResponsiveDataTable label="Finance transactions" headers={["Transaction ID", "Date and time", "Transaction type", "Customer or supplier", "Related booking", "Payment method", "Account", "Incoming", "Outgoing", "Recorded by", "Status"]} rows={rows} monetaryColumns={[7, 8]} priorityColumns={[0, 2]} />
      {maxPage > 1 ? <QueryPagination page={page} pageSize={pageSize} totalItems={total} query={{ ...params, page: String(page) }} /> : null}
    </> : <div className="empty-state"><h2>No movements match</h2><p>Adjust filters or clear them to view the ledger.</p></div>}
  </div></PageContainer>;
}
