import "server-only";
import Decimal from "decimal.js";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadFinanceSnapshot, type FinanceSnapshot } from "@/features/finance/read-model";
import { calculateCustomerBalance, calculateNetCollections, type MoneyMovement } from "@/lib/money/booking";
import { calculateWageBalances, type WageMovement } from "@/lib/money/staff-wages";
import { indiaDateKey } from "@/features/calendar/model";
import { recordServerPerformance } from "@/lib/performance/supabase-fetch";
import { buildMonthlyFinanceSeries, type MonthlyFinanceSeries } from "./monthly-series-model";
export { buildMonthlyFinanceSeries } from "./monthly-series-model";

export type ReportRow = Record<string, unknown>;
type QueryResult = { data: ReportRow[] | null; error: { message: string } | null };
async function allRows(fetchPage: (from: number, to: number) => Promise<QueryResult>, onRequest?: () => void): Promise<QueryResult> {
  const rows: ReportRow[] = [];
  for (let from = 0; ; from += 1000) {
    onRequest?.();
    const page = await fetchPage(from, from + 999);
    if (page.error) return { data: null, error: page.error };
    rows.push(...(page.data ?? []));
    if ((page.data ?? []).length < 1000) return { data: rows, error: null };
  }
}
const money = (value: unknown) => new Decimal(typeof value === "string" || typeof value === "number" ? value : 0);
const relation = (value: unknown): ReportRow | null => Array.isArray(value) ? value[0] as ReportRow ?? null : value && typeof value === "object" ? value as ReportRow : null;
const sessionAmount = (session: ReportRow) => session.pricing_mode === "per_plate" ? money(session.plate_rate).mul(Number(session.billable_plates ?? 0)) : money(session.fixed_fee);
function dayAfter(key: string) { const [year, month, day] = key.split("-").map(Number); const next = new Date(Date.UTC(year, month - 1, day + 1)); return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`; }
const shiftMonth = (date: string, offset: number) => { const [year, month] = date.split("-").map(Number); const value = new Date(Date.UTC(year, month - 1 + offset, 1)); return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}`; };
const monthKey = (date: string) => date.slice(0, 7);

export async function loadMonthlyFinanceSeries(supabase: SupabaseClient, end: string): Promise<MonthlyFinanceSeries> {
  const startedAt = performance.now();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  let databaseRequests = 0;
  const countRequest = () => { databaseRequests += 1; };
  const lastMonth = monthKey(end);
  const months = Array.from({ length: 12 }, (_, index) => shiftMonth(lastMonth, index - 11));
  const firstDay = `${months[0]}-01`;
  const [lastYear, lastMonthNumber] = lastMonth.split("-").map(Number);
  const lastDay = `${lastMonth}-${String(new Date(Date.UTC(lastYear, lastMonthNumber, 0)).getUTCDate()).padStart(2, "0")}`;
  const sessionStart = `${firstDay}T00:00:00+05:30`;
  const sessionEnd = `${dayAfter(`${lastMonth}-01`)}T00:00:00+05:30`;
  const [sessionResult, movementResult, expenseResult] = await Promise.all([
    allRows(async (from, to) => { const { data, error } = await supabase.from("booking_sessions").select("id,booking_id,starts_at,session_status,pricing_mode,billable_plates,plate_rate,fixed_fee").gte("starts_at", sessionStart).lt("starts_at", sessionEnd).order("starts_at").order("id").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }, countRequest),
    allRows(async (from, to) => { const { data, error } = await supabase.from("money_movements").select("id,movement_type,amount,transaction_date,original_transaction_id").gte("transaction_date", firstDay).lte("transaction_date", lastDay).order("transaction_date").order("id").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }, countRequest),
    allRows(async (from, to) => { const { data, error } = await supabase.from("expenses").select("id,expense_classification,amount,incurred_date").eq("status", "incurred").gte("incurred_date", firstDay).lte("incurred_date", lastDay).order("incurred_date").order("id").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }, countRequest),
  ]);
  if (sessionResult.error || movementResult.error || expenseResult.error) {
    recordServerPerformance("reports.monthly_series", startedAt, { database_requests: databaseRequests }, correlationId);
    return { ...buildMonthlyFinanceSeries(months, [], [], [], [], []), unavailable: "Some chart history is unavailable because hosted finance or session data could not be read." };
  }
  const sessions = sessionResult.data ?? [];
  const sessionIds = sessions.map((session) => String(session.id));
  const sessionChunks = Array.from({ length: Math.ceil(sessionIds.length / 250) }, (_, index) => sessionIds.slice(index * 250, (index + 1) * 250));
  const allocationResults = await Promise.all(sessionChunks.map((ids) => allRows(async (from, to) => {
    const { data, error } = await supabase.from("expense_allocations").select("id,booking_session_id,amount").in("booking_session_id", ids).order("id").range(from, to);
    return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null };
  }, countRequest)));
  const movements = movementResult.data ?? [];
  const originalIds = [...new Set(movements.filter((movement) => movement.movement_type === "reversal" && movement.original_transaction_id).map((movement) => String(movement.original_transaction_id)))];
  const originalChunks = Array.from({ length: Math.ceil(originalIds.length / 250) }, (_, index) => originalIds.slice(index * 250, (index + 1) * 250));
  const originalResults = await Promise.all(originalChunks.map((ids) => allRows(async (from, to) => {
    const { data, error } = await supabase.from("money_movements").select("id,movement_type").in("id", ids).order("id").range(from, to);
    return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null };
  }, countRequest)));
  const failed = allocationResults.some((result) => result.error) || originalResults.some((result) => result.error);
  recordServerPerformance("reports.monthly_series", startedAt, { database_requests: databaseRequests }, correlationId);
  const series = buildMonthlyFinanceSeries(months, sessions, allocationResults.flatMap((result) => result.data ?? []), expenseResult.data ?? [], movements, originalResults.flatMap((result) => result.data ?? []));
  return failed ? { ...series, unavailable: "Some chart history is unavailable because hosted finance or session data could not be read." } : series;
}

export type EventProfitability = { bookingId: string; code: string; customer: string; date: string; bookingType: string; service: Decimal; ingredient: Decimal; staff: Decimal; transport: Decimal; other: Decimal; direct: Decimal; contribution: Decimal; margin: string | null; costStatus: string; complete: false };
export type ReportDataset = {
  snapshot: FinanceSnapshot;
  customers: ReportRow[];
  bookings: ReportRow[];
  sessions: ReportRow[];
  movements: ReportRow[];
  expenses: ReportRow[];
  staff: ReportRow[];
  allocations: ReportRow[];
  eventProfitability: EventProfitability[];
  customerBalances: Array<{ id: string; name: string; mobile: string; bookings: number; completed: number; lastEvent: string; collections: Decimal; periodCollections: Decimal; outstanding: Decimal; credit: Decimal }>;
  staffBalances: Array<{ id: string; name: string; workdays: number; events: number; incurred: string; paid: string; pending: string }>;
  unavailable: string | null;
};

export async function loadReportDataset(supabase: SupabaseClient, start: string, end: string): Promise<ReportDataset> {
  const [{ data: snapshot }, customersResult, bookingsResult, sessionsResult, movementsResult, expensesResult, staffResult, allocationsResult] = await Promise.all([
    loadFinanceSnapshot(supabase, start, end).then((value) => ({ data: value })),
    allRows(async (from, to) => { const { data, error } = await supabase.from("customers").select("id,customer_code,full_name,mobile,created_at").order("created_at", { ascending: true }).range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
    allRows(async (from, to) => { const { data, error } = await supabase.from("bookings").select("id,booking_code,customer_id,booking_type,booking_status,function_type,default_venue,pricing_snapshot,customers(id,full_name,mobile)").order("id").range(from, to); return { data: data as unknown as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
    allRows(async (from, to) => { const { data, error } = await supabase.from("booking_sessions").select("id,booking_id,session_code,session_name,starts_at,ends_at,session_status,meal_type,expected_plates,billable_plates,served_plates,pricing_mode,plate_rate,fixed_fee").gte("starts_at", `${start}T00:00:00+05:30`).lt("starts_at", `${dayAfter(end)}T00:00:00+05:30`).order("starts_at").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
    allRows(async (from, to) => { const { data, error } = await supabase.from("money_movements").select("id,transaction_code,booking_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,original_transaction_id,expense_id,supplier_id,counterparty_name,created_at").lte("transaction_date", end).order("transaction_date").order("id").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
    allRows(async (from, to) => { const { data, error } = await supabase.from("expenses").select("id,expense_code,booking_id,source_type,source_id,supplier_id,supplier_name_snapshot,category,incurred_date,purchase_date,service_date,amount,status,expense_classification,due_date,description").eq("status", "incurred").lte("incurred_date", end).order("incurred_date").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
    allRows(async (from, to) => { const { data, error } = await supabase.from("booking_staff").select("id,booking_id,worker_name,worker_role,work_date,agreed_salary,assignment_status").gte("work_date", start).lte("work_date", end).order("work_date").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
    allRows(async (from, to) => { const { data, error } = await supabase.from("expense_allocations").select("id,expense_id,booking_id,booking_session_id,allocation_type,amount,allocation_basis").order("id").range(from, to); return { data: data as ReportRow[] | null, error: error ? { message: error.message } : null }; }),
  ]);
  const customers = customersResult.data ?? [], bookings = bookingsResult.data ?? [], sessions = sessionsResult.data ?? [], movements = movementsResult.data ?? [], expenses = expensesResult.data ?? [], staff = staffResult.data ?? [], allocations = allocationsResult.data ?? [];
  const errors = [customersResult, bookingsResult, sessionsResult, movementsResult, expensesResult, staffResult, allocationsResult].some((result) => result.error);
  const bookingById = new Map(bookings.map((booking) => [String(booking.id), booking]));
  const completedSessionIds = new Set(sessions.filter((session) => session.session_status === "completed").map((session) => String(session.id)));
  const expensesById = new Map(expenses.map((expense) => [String(expense.id), expense]));
  const allocationsInRange = allocations.filter((allocation) => completedSessionIds.has(String(allocation.booking_session_id)));
  const costParts = new Map<string, { ingredient: Decimal; staff: Decimal; transport: Decimal; other: Decimal }>();
  for (const allocation of allocationsInRange) {
    const key = String(allocation.booking_id);
    const expense = expensesById.get(String(allocation.expense_id));
    const category = String(expense?.category ?? "").toLocaleLowerCase("en-IN");
    const part = costParts.get(key) ?? { ingredient: new Decimal(0), staff: new Decimal(0), transport: new Decimal(0), other: new Decimal(0) };
    const target = expense?.source_type === "booking_staff" ? "staff" : /ingredient|food|grocery|vegetable|meat|provision/.test(category) ? "ingredient" : /transport|vehicle|fuel|travel/.test(category) ? "transport" : "other";
    part[target] = part[target].plus(money(allocation.amount));
    costParts.set(key, part);
  }
  const grouped = new Map<string, { service: Decimal; direct: Decimal; date: string }>();
  for (const session of sessions) {
    const bookingId = String(session.booking_id);
    const booking = bookingById.get(bookingId);
    if (!booking || session.session_status !== "completed") continue;
    const date = indiaDateKey(String(session.starts_at));
    const row = grouped.get(bookingId) ?? { service: new Decimal(0), direct: new Decimal(0), date };
    row.service = row.service.plus(sessionAmount(session));
    const parts = costParts.get(bookingId);
    row.direct = parts ? parts.ingredient.plus(parts.staff).plus(parts.transport).plus(parts.other) : new Decimal(0);
    grouped.set(bookingId, row);
  }
  const eventProfitability = [...grouped].map(([bookingId, aggregate]) => {
    const booking = bookingById.get(bookingId)!;
    const customer = relation(booking.customers);
    const contribution = aggregate.service.minus(aggregate.direct);
    const parts = costParts.get(bookingId) ?? { ingredient: new Decimal(0), staff: new Decimal(0), transport: new Decimal(0), other: new Decimal(0) };
    const bookingExpenses = expenses.filter((expense) => String(expense.booking_id) === bookingId || (expense.source_type === "booking_staff" && staff.some((assignment) => String(assignment.id) === String(expense.source_id) && String(assignment.booking_id) === bookingId)));
    const allocatedForExpense = new Map<string, Decimal>();
    for (const allocation of allocations) allocatedForExpense.set(String(allocation.expense_id), (allocatedForExpense.get(String(allocation.expense_id)) ?? new Decimal(0)).plus(money(allocation.amount)));
    const incomplete = bookingExpenses.some((expense) => ["direct_session", "shared_booking", "unallocated"].includes(String(expense.expense_classification)) && money(expense.amount).minus(allocatedForExpense.get(String(expense.id)) ?? 0).gt(0));
    return { bookingId, code: String(booking.booking_code), customer: String(customer?.full_name ?? "Customer unavailable"), date: aggregate.date,
      bookingType: String(booking.booking_type), service: aggregate.service, ingredient: parts.ingredient, staff: parts.staff, transport: parts.transport, other: parts.other, direct: aggregate.direct, contribution,
      margin: aggregate.service.isZero() ? null : contribution.div(aggregate.service).mul(100).toDecimalPlaces(2).toFixed(2), costStatus: incomplete ? "Incomplete: cost allocation pending" : "Provisional: shared charges/discount allocation unresolved", complete: false as const };
  });

  const paymentRows = movements.filter((movement) => movement.booking_id && ["customer_advance", "customer_payment", "refund", "reversal"].includes(String(movement.movement_type)));
  const customerBalances = customers.map((customer) => {
    const customerBookings = bookings.filter((booking) => String(booking.customer_id) === String(customer.id));
    const ids = new Set(customerBookings.map((booking) => String(booking.id)));
    const customerMovements = paymentRows.filter((movement) => ids.has(String(movement.booking_id)));
    const collections = money(calculateNetCollections(customerMovements.map((movement): MoneyMovement => ({ id: String(movement.id), movementType: String(movement.movement_type) as MoneyMovement["movementType"], amount: String(movement.amount), originalTransactionId: movement.original_transaction_id ? String(movement.original_transaction_id) : null }))));
    const currentPeriodRows = customerMovements.filter((movement) => String(movement.transaction_date) >= start && String(movement.transaction_date) <= end);
    const movementsById = new Map(customerMovements.map((movement) => [String(movement.id), movement]));
    const signed = (movement: ReportRow): Decimal => {
      const type = String(movement.movement_type);
      if (type === "customer_advance" || type === "customer_payment") return money(movement.amount);
      if (type === "refund") return money(movement.amount).negated();
      if (type === "reversal") { const original = movementsById.get(String(movement.original_transaction_id)); return original ? signed(original).negated() : new Decimal(0); }
      return new Decimal(0);
    };
    const periodCollections = currentPeriodRows.reduce((total, movement) => total.plus(signed(movement)), new Decimal(0));
    let outstanding = new Decimal(0), credit = new Decimal(0);
    for (const booking of customerBookings) {
      if (!["confirmed", "in_progress", "completed"].includes(String(booking.booking_status))) continue;
      const pricing = booking.pricing_snapshot as ReportRow | null;
      const bookingMoves = customerMovements.filter((movement) => String(movement.booking_id) === String(booking.id));
      const net = calculateNetCollections(bookingMoves.map((movement): MoneyMovement => ({ id: String(movement.id), movementType: String(movement.movement_type) as MoneyMovement["movementType"], amount: String(movement.amount), originalTransactionId: movement.original_transaction_id ? String(movement.original_transaction_id) : null })));
      const balance = calculateCustomerBalance(String(pricing?.grand_total_pre_tax ?? "0.00"), net);
      outstanding = outstanding.plus(balance.outstanding); credit = credit.plus(balance.credit);
    }
    const customerSessions = sessions.filter((session) => ids.has(String(session.booking_id)));
    const completed = new Set(customerSessions.filter((session) => session.session_status === "completed").map((session) => String(session.booking_id))).size;
    const lastEvent = customerSessions.reduce((latest, session) => { const key = indiaDateKey(String(session.starts_at)); return key > latest ? key : latest; }, "");
    return { id: String(customer.id), name: String(customer.full_name), mobile: String(customer.mobile), bookings: customerSessions.length ? new Set(customerSessions.map((session) => String(session.booking_id))).size : 0,
      completed, lastEvent, collections, periodCollections, outstanding, credit };
  });

  const staffExpenseById = new Map(expenses.filter((expense) => expense.source_type === "booking_staff").map((expense) => [String(expense.source_id), expense]));
  const staffExpenseIds = new Set([...staffExpenseById.values()].map((expense) => String(expense.id)));
  const staffMovements = movements.filter((movement) => staffExpenseIds.has(String(movement.expense_id)) && ["staff_salary_payment", "reversal"].includes(String(movement.movement_type)));
  const wages = calculateWageBalances(staff.map((assignment) => ({ id: String(assignment.id), agreedSalary: String(assignment.agreed_salary), incurred: assignment.assignment_status === "work_confirmed" && staffExpenseById.has(String(assignment.id)) })), staffMovements.flatMap((movement) => {
    const expense = expenses.find((row) => String(row.id) === String(movement.expense_id));
    return expense ? [{ id: String(movement.id), assignmentId: String(expense.source_id), movementType: String(movement.movement_type) as WageMovement["movementType"], amount: String(movement.amount), originalTransactionId: movement.original_transaction_id ? String(movement.original_transaction_id) : null }] : [];
  }));
  const staffBalances = staff.map((assignment) => {
    const wage = wages.find((row) => row.assignmentId === String(assignment.id));
    return { id: String(assignment.id), name: String(assignment.worker_name), workdays: 1, events: 1, incurred: String(wage?.incurred ?? "0.00"), paid: String(wage?.paid ?? "0.00"), pending: String(wage?.pending ?? assignment.agreed_salary) };
  });
  return { snapshot, customers, bookings, sessions, movements, expenses, staff, allocations, eventProfitability, customerBalances, staffBalances,
    unavailable: !snapshot.available ? snapshot.message : errors ? "One or more authorized report datasets could not be read. Verify the Phase 5 tables and owner RLS policies." : null };
}
