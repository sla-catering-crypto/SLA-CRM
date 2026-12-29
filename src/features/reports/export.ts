import Decimal from "decimal.js";
import { formatDate } from "@/lib/format/india";
import type { ReportDataset, ReportRow } from "./read-model";
import { toCsv } from "./range";

const text = (row: ReportRow, key: string) => row[key] === null || row[key] === undefined ? "" : String(row[key]);
const amount = (row: ReportRow, key: string) => new Decimal(text(row, key) || "0").toFixed(2);
const day = (value: string) => value ? formatDate(value) : "";
function bookingRelation(row: ReportRow) { const customer = row.customers; return Array.isArray(customer) ? customer[0] as ReportRow | undefined : customer as ReportRow | undefined; }

export function buildReportCsv(type: string, data: ReportDataset, from: string, to: string): { filename: string; csv: string } | null {
  if (type === "customers") return { filename: "customers.csv", csv: toCsv(["Customer ID", "Customer code", "Customer name", "Mobile", "Bookings", "Completed bookings", "Most recent event", "Collections in period INR", "Outstanding INR", "Credit INR"], data.customerBalances.map((row) => [row.id, data.customers.find((customer) => String(customer.id) === row.id)?.customer_code, row.name, row.mobile, row.bookings, row.completed, row.lastEvent ? day(row.lastEvent) : "", row.periodCollections.toFixed(2), row.outstanding.toFixed(2), row.credit.toFixed(2)])) };
  if (type === "bookings" || type === "outside-vanta") {
    const rows = data.bookings.filter((booking) => data.sessions.some((session) => String(session.booking_id) === String(booking.id)) && (type !== "outside-vanta" || booking.booking_type === "outside_vanta")).map((booking) => {
      const sessions = data.sessions.filter((session) => String(session.booking_id) === String(booking.id));
      const customer = bookingRelation(booking);
      const pricing = booking.pricing_snapshot as ReportRow | null;
      return [text(booking, "id"), text(booking, "booking_code"), text(customer ?? {}, "full_name"), type === "outside-vanta" ? "Outside Vanta" : text(booking, "booking_type"), text(booking, "booking_status"), text(booking, "function_type"), sessions.length ? day(String(sessions[0].starts_at)) : "", sessions.length ? day(String(sessions[sessions.length - 1].starts_at)) : "", sessions.length, new Decimal(String(pricing?.grand_total_pre_tax ?? 0)).toFixed(2)];
    });
    return { filename: `${type}.csv`, csv: toCsv(["Booking ID", "Booking code", "Customer", "Booking type", "Status", "Function", "First session date", "Last session date", "Sessions in range", "Saved total INR"], rows) };
  }
  if (["customer-payments", "staff-payments", "transaction-history"].includes(type)) {
    const allowed = type === "customer-payments" ? ["customer_advance", "customer_payment", "refund", "reversal"] : type === "staff-payments" ? ["staff_salary_payment", "reversal"] : null;
    const rows = data.movements.filter((movement) => String(movement.transaction_date) >= from && String(movement.transaction_date) <= to && (!allowed || allowed.includes(String(movement.movement_type)))).map((movement) => [text(movement, "id"), text(movement, "transaction_code"), day(text(movement, "transaction_date")), text(movement, "booking_id"), text(movement, "expense_id"), text(movement, "movement_type"), amount(movement, "amount"), text(movement, "payment_method"), text(movement, "counterparty_name")]);
    return { filename: `${type}.csv`, csv: toCsv(["Transaction ID", "Transaction code", "Date", "Booking ID", "Expense ID", "Movement type", "Amount INR", "Payment method", "Counterparty"], rows) };
  }
  if (type === "supplier-purchases" || type === "expenses") {
    const rows = data.expenses.filter((expense) => String(expense.incurred_date) >= from && String(expense.incurred_date) <= to && (type !== "supplier-purchases" || expense.source_type === "supplier_purchase")).map((expense) => [text(expense, "id"), text(expense, "expense_code"), day(text(expense, "incurred_date")), text(expense, "source_type"), text(expense, "supplier_name_snapshot"), text(expense, "category"), text(expense, "expense_classification"), amount(expense, "amount"), text(expense, "booking_id"), text(expense, "description")]);
    return { filename: `${type}.csv`, csv: toCsv(["Expense ID", "Expense code", "Incurred date", "Source type", "Supplier", "Category", "Classification", "Amount INR", "Booking ID", "Description"], rows) };
  }
  if (type === "event-profitability") return { filename: "event-profitability.csv", csv: toCsv(["Booking ID", "Booking code", "Customer", "Service date", "Booking type", "Service charge INR", "Ingredient costs INR", "Staff costs INR", "Transportation costs INR", "Other direct costs INR", "Event contribution INR", "Contribution margin percent", "Cost status"], data.eventProfitability.map((event) => [event.bookingId, event.code, event.customer, day(event.date), event.bookingType, event.service.toFixed(2), event.ingredient.toFixed(2), event.staff.toFixed(2), event.transport.toFixed(2), event.other.toFixed(2), event.contribution.toFixed(2), event.margin ?? "", event.costStatus])) };
  if (type === "monthly-summaries") return { filename: "monthly-summary.csv", csv: toCsv(["From", "To", "Opening funds INR", "Customer collections INR", "Earned revenue INR", "Expenses incurred INR", "Expenses paid INR", "Operating result INR", "Customer outstanding INR", "Supplier outstanding INR", "Staff outstanding INR", "Owner contributions INR", "Owner withdrawals INR", "Closing funds INR", "Provisional"], [[day(from), day(to), data.snapshot.openingFunds, data.snapshot.collections, data.snapshot.earnedRevenue, data.snapshot.incurredExpenses, data.snapshot.expensesPaid, data.snapshot.operatingResult, data.snapshot.customerOutstanding, data.snapshot.supplierOutstanding, data.snapshot.staffOutstanding, data.snapshot.ownerContributions, data.snapshot.ownerWithdrawals, data.snapshot.closingFunds, "true"]]) };
  if (type === "outstanding-balances") {
    const customers = data.customerBalances.flatMap((row) => [
      ...(row.outstanding.gt(0) ? [["Customer receivable", row.id, row.name, row.outstanding.toFixed(2)]] : []),
      ...(row.credit.gt(0) ? [["Customer credit", row.id, row.name, row.credit.toFixed(2)]] : []),
    ]);
    return { filename: "outstanding-balances.csv", csv: toCsv(["Balance type", "Record ID", "Name", "Amount INR"], [...customers, ["Supplier payables total", "", "Supplier balances", data.snapshot.supplierOutstanding], ["Staff payables total", "", "Staff balances", data.snapshot.staffOutstanding]]) };
  }
  return null;
}
