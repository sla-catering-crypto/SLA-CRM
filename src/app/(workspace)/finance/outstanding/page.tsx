import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatINR } from "@/lib/format/india";

export default async function OutstandingPage() {
  const { supabase } = await requireOwner();
  const [bookingResult, expenseResult, movementResult] = await Promise.all([
    supabase.from("bookings").select("id,booking_code,booking_status,pricing_snapshot,customers(full_name)").in("booking_status", ["confirmed", "in_progress", "completed"]).limit(5000),
    supabase.from("expenses").select("id,expense_code,booking_id,source_id,source_type,supplier_id,supplier_name_snapshot,amount,incurred_date,description,status").eq("status", "incurred").limit(10000),
    supabase.from("money_movements").select("id,booking_id,expense_id,movement_type,amount,original_transaction_id,transaction_date").limit(15000),
  ]);
  const movements = movementResult.data ?? []; const byId = new Map(movements.map((move) => [move.id, move]));
  const customerRows: ResponsiveTableRow[] = (bookingResult.data ?? []).flatMap((booking) => {
    const customerMoves = movements.filter((move) => move.booking_id === booking.id && ["customer_advance", "customer_payment", "refund", "reversal"].includes(move.movement_type));
    const collected = customerMoves.reduce((sum, move) => {
      if (["customer_advance", "customer_payment"].includes(move.movement_type)) return sum.plus(move.amount);
      if (move.movement_type === "refund") return sum.minus(move.amount);
      if (move.movement_type === "reversal") { const original = byId.get(move.original_transaction_id ?? ""); if (original?.movement_type === "customer_advance" || original?.movement_type === "customer_payment") return sum.minus(move.amount); if (original?.movement_type === "refund") return sum.plus(move.amount); }
      return sum;
    }, new Decimal(0));
    const pricing = booking.pricing_snapshot as Record<string, unknown> | null; const total = new Decimal(String(pricing?.grand_total_pre_tax ?? "0"));
    const due = Decimal.max(total.minus(collected), 0); if (due.isZero()) return [];
    const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
    return [{ id: booking.id, searchText: `${booking.booking_code} ${customer?.full_name ?? ""}`,
      cells: [<Link key={booking.id} href={`/bookings/${booking.id}`}>{booking.booking_code}</Link>, customer?.full_name ?? "Customer", "Customer", formatINR(total.toFixed(2)), formatINR(collected.toFixed(2)), formatINR(due.toFixed(2)), <StatusTag key={`${booking.id}-due`} label="Outstanding" type="warm-gray" />] }];
  });
  const supplierRows: ResponsiveTableRow[] = (expenseResult.data ?? []).filter((expense) => expense.source_type === "supplier_purchase").flatMap((expense) => {
    const paid = movements.filter((move) => move.expense_id === expense.id).reduce((sum, move) => {
      if (move.movement_type === "supplier_payment") return sum.plus(move.amount);
      const original = move.movement_type === "reversal" ? byId.get(move.original_transaction_id ?? "") : undefined;
      return original?.movement_type === "supplier_payment" ? sum.minus(move.amount) : sum;
    }, new Decimal(0));
    const due = Decimal.max(new Decimal(expense.amount).minus(paid), 0); if (due.isZero()) return [];
    return [{ id: expense.id, searchText: `${expense.expense_code} ${expense.supplier_name_snapshot} ${expense.description}`,
      cells: [<Link key={expense.id} href={`/finance/expenses/${expense.id}`}>{expense.expense_code}</Link>, expense.supplier_name_snapshot || "Supplier", "Supplier", formatINR(expense.amount), formatINR(paid.toFixed(2)), formatINR(due.toFixed(2)), <Link key={`${expense.id}-pay`} href={`/finance/expenses/${expense.id}`}>Pay supplier</Link>] }];
  });
  const staffTotal = (expenseResult.data ?? []).filter((expense) => expense.source_type === "booking_staff").reduce((total, expense) => {
    const paid = movements.filter((move) => move.expense_id === expense.id).reduce((sum, move) => {
      if (move.movement_type === "staff_salary_payment") return sum.plus(move.amount);
      const original = move.movement_type === "reversal" ? byId.get(move.original_transaction_id ?? "") : undefined;
      return original?.movement_type === "staff_salary_payment" ? sum.minus(move.amount) : sum;
    }, new Decimal(0));
    return total.plus(Decimal.max(new Decimal(expense.amount).minus(paid), 0));
  }, new Decimal(0));
  const customerTotal = customerRows.reduce((sum, row) => sum.plus(String(row.cells[5]).replace(/[^\d.]/g, "")), new Decimal(0));
  const supplierTotal = supplierRows.reduce((sum, row) => sum.plus(String(row.cells[5]).replace(/[^\d.]/g, "")), new Decimal(0));
  const unavailable = Boolean(bookingResult.error || expenseResult.error || movementResult.error);
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Outstanding" current="Outstanding" description="Customer balances, supplier dues and staff wages are calculated separately from available cash." />
    {unavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Outstanding balances unavailable" subtitle="Verify the owner read policies, account configuration and Phase 5 schema." /> : <>
      <section className="summary-grid"><SummaryTile label="Customer outstanding">{formatINR(customerTotal.toFixed(2))}</SummaryTile><SummaryTile label="Supplier outstanding">{formatINR(supplierTotal.toFixed(2))}</SummaryTile><SummaryTile label="Staff outstanding">{formatINR(staffTotal.toFixed(2))}</SummaryTile></section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Customer balances</h2></div>{customerRows.length ? <ResponsiveDataTable label="Customer outstanding" headers={["Booking", "Customer", "Type", "Booked amount", "Net collected", "Due", "Action"]} rows={customerRows} pageSize={20} searchable monetaryColumns={[3, 4, 5]} /> : <p>No customer balances are outstanding.</p>}</section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Supplier bills</h2></div>{supplierRows.length ? <ResponsiveDataTable label="Supplier outstanding" headers={["Expense", "Supplier", "Type", "Purchase", "Paid", "Due", "Action"]} rows={supplierRows} pageSize={20} searchable monetaryColumns={[3, 4, 5]} /> : <p>No supplier dues are outstanding.</p>}</section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Staff wages</h2></div><p>Remaining staff wages: {formatINR(staffTotal.toFixed(2))}</p><Link href="/finance/staff-payments" className="cds--btn cds--btn--tertiary">Review staff payment details</Link></section>
      <p className="finance-inline-note">Supplier settlements and staff salary settlements reduce payables and funds; they do not add a second expense.</p>
    </>}
  </div></PageContainer>;
}
