import Decimal from "decimal.js";
import { indiaDateKey } from "@/features/calendar/model";

type Row = Record<string, unknown>;
const money = (value: unknown) => new Decimal(typeof value === "string" || typeof value === "number" ? value : 0);

export type MonthlyFinancePoint = { group: string; key: string; value: number; exact: string };
export type MonthlyFinanceSeries = {
  months: string[];
  revenue: MonthlyFinancePoint[];
  collectionsExpenses: MonthlyFinancePoint[];
  operatingResult: MonthlyFinancePoint[];
  completed: MonthlyFinancePoint[];
  cashFlow: MonthlyFinancePoint[];
  unavailable: string | null;
};

export function buildMonthlyFinanceSeries(months: string[], sessions: Row[], allocations: Row[], expenses: Row[], movements: Row[], originals: Row[]): MonthlyFinanceSeries {
  const zeroes = () => new Map(months.map((month) => [month, new Decimal(0)]));
  const revenue = zeroes(), directCosts = zeroes(), overhead = zeroes(), collections = zeroes(), expensesPaid = zeroes(), contributions = zeroes(), withdrawals = zeroes();
  const sessionById = new Map(sessions.map((session) => [String(session.id), session]));
  const completedIds = new Set<string>();
  const completedBookings = new Map(months.map((month) => [month, new Set<string>()]));
  for (const session of sessions) {
    if (session.session_status !== "completed") continue;
    const serviceDate = indiaDateKey(String(session.starts_at));
    const month = serviceDate.slice(0, 7);
    if (!revenue.has(month)) continue;
    const amount = session.pricing_mode === "per_plate"
      ? money(session.plate_rate).mul(String(session.billable_plates ?? 0))
      : money(session.fixed_fee);
    revenue.set(month, (revenue.get(month) ?? new Decimal(0)).plus(amount));
    completedIds.add(String(session.id));
    completedBookings.get(month)?.add(String(session.booking_id));
  }
  for (const allocation of allocations) {
    const sessionId = String(allocation.booking_session_id ?? "");
    if (!completedIds.has(sessionId)) continue;
    const session = sessionById.get(sessionId);
    if (!session) continue;
    const month = indiaDateKey(String(session.starts_at)).slice(0, 7);
    if (directCosts.has(month)) directCosts.set(month, (directCosts.get(month) ?? new Decimal(0)).plus(money(allocation.amount)));
  }
  for (const expense of expenses) {
    if (expense.expense_classification !== "general_operating") continue;
    const month = String(expense.incurred_date).slice(0, 7);
    if (overhead.has(month)) overhead.set(month, (overhead.get(month) ?? new Decimal(0)).plus(money(expense.amount)));
  }
  const movementById = new Map([...movements, ...originals].map((movement) => [String(movement.id), movement]));
  for (const movement of movements) {
    const month = String(movement.transaction_date).slice(0, 7);
    if (!collections.has(month)) continue;
    const type = String(movement.movement_type);
    const amount = money(movement.amount);
    const originalType = type === "reversal" ? movementById.get(String(movement.original_transaction_id))?.movement_type : null;
    if (["customer_advance", "customer_payment"].includes(type)) collections.set(month, (collections.get(month) ?? new Decimal(0)).plus(amount));
    else if (["customer_advance", "customer_payment"].includes(String(originalType))) collections.set(month, (collections.get(month) ?? new Decimal(0)).minus(amount));
    if (["supplier_payment", "staff_salary_payment", "other_expense"].includes(type)) expensesPaid.set(month, (expensesPaid.get(month) ?? new Decimal(0)).plus(amount));
    else if (["supplier_payment", "staff_salary_payment", "other_expense"].includes(String(originalType))) expensesPaid.set(month, (expensesPaid.get(month) ?? new Decimal(0)).minus(amount));
    if (type === "owner_contribution") contributions.set(month, (contributions.get(month) ?? new Decimal(0)).plus(amount));
    else if (originalType === "owner_contribution") contributions.set(month, (contributions.get(month) ?? new Decimal(0)).minus(amount));
    if (type === "owner_withdrawal") withdrawals.set(month, (withdrawals.get(month) ?? new Decimal(0)).plus(amount));
    else if (originalType === "owner_withdrawal") withdrawals.set(month, (withdrawals.get(month) ?? new Decimal(0)).minus(amount));
  }
  const point = (group: string, month: string, amount: Decimal): MonthlyFinancePoint => ({ group, key: month, value: Number(amount.toFixed(2)), exact: amount.toFixed(2) });
  return {
    months,
    revenue: months.map((month) => point("Earned revenue", month, revenue.get(month) ?? new Decimal(0))),
    collectionsExpenses: months.flatMap((month) => [point("Customer collections", month, collections.get(month) ?? new Decimal(0)), point("Expenses paid", month, expensesPaid.get(month) ?? new Decimal(0))]),
    operatingResult: months.map((month) => point("Operating result", month, (revenue.get(month) ?? new Decimal(0)).minus(directCosts.get(month) ?? 0).minus(overhead.get(month) ?? 0))),
    completed: months.map((month) => { const count = completedBookings.get(month)?.size ?? 0; return { group: "Completed events", key: month, value: count, exact: String(count) }; }),
    cashFlow: months.flatMap((month) => [point("Collections", month, collections.get(month) ?? new Decimal(0)), point("Owner contributions", month, contributions.get(month) ?? new Decimal(0)), point("Expenses paid", month, expensesPaid.get(month) ?? new Decimal(0)), point("Owner withdrawals", month, withdrawals.get(month) ?? new Decimal(0))]),
    unavailable: null,
  };
}
