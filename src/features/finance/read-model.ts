import Decimal from "decimal.js";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordServerPerformance } from "@/lib/performance/supabase-fetch";

type Row = Record<string, unknown>;
const dec = (value: unknown) => new Decimal(typeof value === "string" || typeof value === "number" ? value : 0);
const sum = (values: Decimal[]) => values.reduce((total, value) => total.plus(value), new Decimal(0));
type PageResult = { data: Row[] | null; error: { message: string } | null };
async function readAllRows(fetchPage: (from: number, to: number) => Promise<PageResult>, onRequest?: () => void): Promise<PageResult> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    onRequest?.();
    const result = await fetchPage(from, from + 999);
    if (result.error) return { data: null, error: result.error };
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < 1000) return { data: rows, error: null };
  }
}
export type FinanceSnapshot = {
  available: boolean;
  message: string;
  openingFunds: string; closingFunds: string; earnedRevenue: string; collections: string; refunds: string;
  ownerContributions: string; ownerWithdrawals: string;
  regularRevenue: string; outsideVantaRevenue: string; eventContribution: string; staffCosts: string;
  incurredExpenses: string; expensesPaid: string; directCosts: string; overhead: string; assetPurchases: string;
  operatingResult: string; margin: string | null; customerOutstanding: string; supplierOutstanding: string; staffOutstanding: string;
  provisional: boolean; unallocatedAmount: string; unallocatedCount: number;
  accounts: { id: string; name: string; type: string; balance: string }[];
  movements: Row[]; expenses: Row[]; upcomingDues: Row[]; expenseBreakdown: { category: string; amount: string }[];
  reconciliations: Row[]; missingBillCount: number;
};

export async function loadFinanceSnapshot(supabase: SupabaseClient, start: string, end: string): Promise<FinanceSnapshot> {
  const startedAt = performance.now();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  let databaseRequests = 1;
  const countRequest = () => { databaseRequests += 1; };
  const [accountResult, movementResult, expenseResult, bookingResult, sessionResult, allocationResult, reconciliationResult, attachmentsResult] = await Promise.all([
    supabase.rpc("get_payment_accounts"),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("money_movements").select("id,transaction_code,booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,original_transaction_id,expense_id,supplier_id,counterparty_name,created_by,transfer_group_id").lte("transaction_date", end).order("transaction_date", { ascending: false }).order("id", { ascending: false }).range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("expenses").select("id,expense_code,booking_id,source_type,source_id,supplier_id,supplier_name_snapshot,category,category_id,incurred_date,purchase_date,service_date,amount,status,expense_classification,due_date,bill_number,bill_missing_reason,description").eq("status", "incurred").lte("incurred_date", end).order("incurred_date", { ascending: false }).order("id", { ascending: false }).range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("bookings").select("id,booking_code,booking_type,booking_status,pricing_snapshot").in("booking_status", ["confirmed", "in_progress", "completed", "cancelled"]).order("id").range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("booking_sessions").select("id,booking_id,starts_at,session_status,pricing_mode,billable_plates,plate_rate,fixed_fee").lte("starts_at", `${end}T23:59:59+05:30`).order("starts_at").order("id").range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("expense_allocations").select("id,expense_id,booking_id,booking_session_id,allocation_type,amount,allocation_basis").order("id").range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("account_reconciliations").select("id,reconciliation_code,account_id,as_of_date,system_balance,actual_balance,difference,notes,reconciled_at").lte("as_of_date", end).order("as_of_date", { ascending: false }).order("id", { ascending: false }).range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
    readAllRows(async (from, to) => {
      const { data, error } = await supabase.from("expense_attachments").select("id,expense_id").order("id").range(from, to);
      return { data: data as Row[] | null, error: error ? { message: error.message } : null };
    }, countRequest),
  ]);
  const errors = [accountResult.error, movementResult.error, expenseResult.error, bookingResult.error, sessionResult.error, allocationResult.error, reconciliationResult.error, attachmentsResult.error];
  if (errors.some(Boolean)) {
    recordServerPerformance("finance_snapshot", startedAt, { database_requests: databaseRequests }, correlationId);
    return emptySnapshot("Hosted finance records or policies could not be read. Verify Phase 5 installation and owner RLS access.");
  }
  const parsed = accountResult.data as { accounts?: Row[] } | null;
  const accounts = (parsed?.accounts ?? []).filter((account) => account.active === true).map((account) => ({
    id: String(account.id), name: String(account.account_name), type: String(account.account_type), balance: String(account.current_balance ?? "0.00"),
  }));
  const movements = (movementResult.data ?? []) as Row[];
  const expenses = (expenseResult.data ?? []) as Row[];
  const bookings = (bookingResult.data ?? []) as Row[];
  const sessions = (sessionResult.data ?? []) as Row[];
  const allocations = (allocationResult.data ?? []) as Row[];
  const movementById = new Map(movements.map((movement) => [String(movement.id), movement]));
  const signedMovement = (movement: Row): Decimal => {
    const type = String(movement.movement_type);
    const amount = dec(movement.amount);
    if (["opening_balance", "customer_advance", "customer_payment", "owner_contribution", "other_income", "internal_transfer_in"].includes(type)) return amount;
    if (["staff_salary_payment", "refund", "supplier_payment", "owner_withdrawal", "other_expense", "internal_transfer_out"].includes(type)) return amount.negated();
    if (type === "reversal") {
      const original = movementById.get(String(movement.original_transaction_id));
      return original ? signedMovement(original).negated() : new Decimal(0);
    }
    return new Decimal(0);
  };
  const monthlyMoves = movements.filter((movement) => String(movement.transaction_date) >= start && String(movement.transaction_date) <= end);
  const openingFunds = sum(movements.filter((movement) => String(movement.transaction_date) < start).map(signedMovement));
  const closingFunds = openingFunds.plus(sum(monthlyMoves.map(signedMovement)));
  const customers = new Map<string, Decimal>();
  for (const movement of movements) {
    if (!movement.booking_id || !["customer_advance", "customer_payment", "refund", "reversal"].includes(String(movement.movement_type))) continue;
    const key = String(movement.booking_id);
    customers.set(key, (customers.get(key) ?? new Decimal(0)).plus(signedMovement(movement)));
  }
  const customerOutstanding = sum(bookings.filter((booking) => ["confirmed", "in_progress", "completed"].includes(String(booking.booking_status))).map((booking) => {
    const pricing = booking.pricing_snapshot as Record<string, unknown> | null;
    const amount = dec(pricing?.grand_total_pre_tax ?? 0);
    return Decimal.max(amount.minus(customers.get(String(booking.id)) ?? new Decimal(0)), 0);
  }));
  const supplierByExpense = new Map<string, Decimal>();
  const staffByExpense = new Map<string, Decimal>();
  for (const movement of movements) {
    if (!movement.expense_id) continue;
    const amount = String(movement.movement_type) === "reversal" ? signedMovement(movement).negated() : dec(movement.amount).times(String(movement.movement_type) === "supplier_payment" || String(movement.movement_type) === "staff_salary_payment" ? 1 : 0);
    const target = String(movement.movement_type) === "supplier_payment" || (String(movement.movement_type) === "reversal" && movementById.get(String(movement.original_transaction_id))?.movement_type === "supplier_payment") ? supplierByExpense : staffByExpense;
    const key = String(movement.expense_id);
    target.set(key, (target.get(key) ?? new Decimal(0)).plus(amount));
  }
  const supplierOutstanding = sum(expenses.filter((expense) => expense.source_type === "supplier_purchase").map((expense) => Decimal.max(dec(expense.amount).minus(supplierByExpense.get(String(expense.id)) ?? 0), 0)));
  const staffOutstanding = sum(expenses.filter((expense) => expense.source_type === "booking_staff").map((expense) => Decimal.max(dec(expense.amount).minus(staffByExpense.get(String(expense.id)) ?? 0), 0)));
  const incurred = sum(expenses.filter((expense) => String(expense.incurred_date) >= start && String(expense.incurred_date) <= end).map((expense) => dec(expense.amount)));
  const expensePaid = sum(monthlyMoves.map((movement) => {
    if (["supplier_payment", "staff_salary_payment", "other_expense"].includes(String(movement.movement_type))) return dec(movement.amount);
    const original = movement.movement_type === "reversal" ? movementById.get(String(movement.original_transaction_id)) : undefined;
    return original && ["supplier_payment", "staff_salary_payment", "other_expense"].includes(String(original.movement_type)) ? dec(movement.amount).negated() : new Decimal(0);
  }));
  const collections = sum(monthlyMoves.map((movement) => {
    if (["customer_advance", "customer_payment"].includes(String(movement.movement_type))) return dec(movement.amount);
    const original = movement.movement_type === "reversal" ? movementById.get(String(movement.original_transaction_id)) : undefined;
    return original && ["customer_advance", "customer_payment"].includes(String(original.movement_type)) ? dec(movement.amount).negated() : new Decimal(0);
  }));
  const refunds = sum(monthlyMoves.map((movement) => {
    if (movement.movement_type === "refund") return dec(movement.amount);
    const original = movement.movement_type === "reversal" ? movementById.get(String(movement.original_transaction_id)) : undefined;
    return original?.movement_type === "refund" ? dec(movement.amount).negated() : new Decimal(0);
  }));
  const completed = new Set(sessions.filter((session) => session.session_status === "completed").map((session) => String(session.id)));
  const sessionById = new Map(sessions.map((session) => [String(session.id), session]));
  const istDate = (value: unknown) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(String(value)));
  const matchedDirect = sum(allocations.filter((allocation) => completed.has(String(allocation.booking_session_id))).map((allocation) => {
    const session = sessionById.get(String(allocation.booking_session_id));
    const sessionDate = session ? istDate(session.starts_at) : "";
    return session && sessionDate >= start && sessionDate <= end ? dec(allocation.amount) : new Decimal(0);
  }));
  const overhead = sum(expenses.filter((expense) => expense.expense_classification === "general_operating" && String(expense.incurred_date) >= start && String(expense.incurred_date) <= end).map((expense) => dec(expense.amount)));
  const assets = sum(expenses.filter((expense) => expense.expense_classification === "asset_purchase" && String(expense.incurred_date) >= start && String(expense.incurred_date) <= end).map((expense) => dec(expense.amount)));
  const sessionEarned = sessions.filter((session) => session.session_status === "completed" && istDate(session.starts_at) >= start && istDate(session.starts_at) <= end).map((session) => ({
    bookingId: String(session.booking_id), amount: session.pricing_mode === "per_plate" ? dec(session.plate_rate).times(Number(session.billable_plates ?? 0)) : dec(session.fixed_fee),
  }));
  const earned = sum(sessionEarned.map((item) => item.amount));
  const bookingTypeById = new Map(bookings.map((booking) => [String(booking.id), String(booking.booking_type)]));
  const regularRevenue = sum(sessionEarned.filter((item) => bookingTypeById.get(item.bookingId) !== "outside_vanta").map((item) => item.amount));
  const outsideVantaRevenue = sum(sessionEarned.filter((item) => bookingTypeById.get(item.bookingId) === "outside_vanta").map((item) => item.amount));
  const expenseBreakdownMap = new Map<string, Decimal>();
  for (const expense of expenses.filter((row) => row.source_type !== "booking_staff" && !["general_operating", "asset_purchase", "unallocated"].includes(String(row.expense_classification)) && String(row.incurred_date) >= start && String(row.incurred_date) <= end)) {
    const category = String(expense.category || "other");
    expenseBreakdownMap.set(category, (expenseBreakdownMap.get(category) ?? new Decimal(0)).plus(dec(expense.amount)));
  }
  const staffExpenseIds = new Set(expenses.filter((expense) => expense.source_type === "booking_staff").map((expense) => String(expense.id)));
  const staffCosts = sum(allocations.filter((allocation) => staffExpenseIds.has(String(allocation.expense_id)) && completed.has(String(allocation.booking_session_id))).map((allocation) => {
    const session = sessionById.get(String(allocation.booking_session_id)); const serviceDate = session ? istDate(session.starts_at) : "";
    return serviceDate >= start && serviceDate <= end ? dec(allocation.amount) : new Decimal(0);
  }));
  if (staffCosts.gt(0)) expenseBreakdownMap.set("staff", staffCosts);
  const allocatedOnCompleted = new Map<string, Decimal>();
  for (const allocation of allocations) {
    const session = sessionById.get(String(allocation.booking_session_id));
    if (!session || session.session_status !== "completed" || istDate(session.starts_at) > end) continue;
    const key = String(allocation.expense_id);
    allocatedOnCompleted.set(key, (allocatedOnCompleted.get(key) ?? new Decimal(0)).plus(dec(allocation.amount)));
  }
  const unallocatedRows = expenses.filter((expense) => ["unallocated", "direct_session", "shared_booking"].includes(String(expense.expense_classification))
    && String(expense.incurred_date) <= end && dec(expense.amount).minus(allocatedOnCompleted.get(String(expense.id)) ?? 0).gt(0));
  const unallocatedAmount = sum(unallocatedRows.map((expense) => Decimal.max(dec(expense.amount).minus(allocatedOnCompleted.get(String(expense.id)) ?? 0), 0)));
  const ownerContributions = sum(monthlyMoves.map((movement) => {
    if (movement.movement_type === "owner_contribution") return dec(movement.amount);
    if (movement.movement_type === "reversal" && movementById.get(String(movement.original_transaction_id))?.movement_type === "owner_contribution") return dec(movement.amount).negated();
    return new Decimal(0);
  }));
  const ownerWithdrawals = sum(monthlyMoves.map((movement) => {
    if (movement.movement_type === "owner_withdrawal") return dec(movement.amount);
    if (movement.movement_type === "reversal" && movementById.get(String(movement.original_transaction_id))?.movement_type === "owner_withdrawal") return dec(movement.amount).negated();
    return new Decimal(0);
  }));
  const result = earned.minus(matchedDirect).minus(overhead);
  const provisional = true;
  recordServerPerformance("finance_snapshot", startedAt, { database_requests: databaseRequests }, correlationId);
  return {
    available: true, message: "", openingFunds: openingFunds.toFixed(2), closingFunds: closingFunds.toFixed(2), earnedRevenue: earned.toFixed(2),
    collections: collections.toFixed(2), refunds: refunds.toFixed(2), ownerContributions: ownerContributions.toFixed(2), ownerWithdrawals: ownerWithdrawals.toFixed(2), incurredExpenses: incurred.toFixed(2), expensesPaid: expensePaid.toFixed(2),
    directCosts: matchedDirect.toFixed(2), overhead: overhead.toFixed(2), assetPurchases: assets.toFixed(2), operatingResult: result.toFixed(2),
    margin: earned.isZero() ? null : result.div(earned).mul(100).toDecimalPlaces(2).toFixed(2), regularRevenue: regularRevenue.toFixed(2),
    outsideVantaRevenue: outsideVantaRevenue.toFixed(2), eventContribution: earned.minus(matchedDirect).toFixed(2), staffCosts: staffCosts.toFixed(2), customerOutstanding: customerOutstanding.toFixed(2),
    supplierOutstanding: supplierOutstanding.toFixed(2), staffOutstanding: staffOutstanding.toFixed(2), provisional, unallocatedAmount: unallocatedAmount.toFixed(2),
    unallocatedCount: unallocatedRows.length, accounts, movements: monthlyMoves.slice(0, 12), expenses: expenses.slice(0, 12),
    expenseBreakdown: [...expenseBreakdownMap].map(([category, amount]) => ({ category, amount: amount.toFixed(2) })),
    reconciliations: (reconciliationResult.data ?? []) as Row[], missingBillCount: (expenseResult.data ?? []).filter((expense) => expense.bill_missing_reason !== "").length,
    upcomingDues: expenses.filter((expense) => expense.due_date && String(expense.due_date) >= start && String(expense.due_date) <= end && (supplierByExpense.get(String(expense.id)) ?? new Decimal(0)).lt(dec(expense.amount))).slice(0, 6),
  };
}

function emptySnapshot(message: string): FinanceSnapshot {
  return { available: false, message, openingFunds: "0.00", closingFunds: "0.00", earnedRevenue: "0.00", collections: "0.00", refunds: "0.00", ownerContributions: "0.00", ownerWithdrawals: "0.00", regularRevenue: "0.00", outsideVantaRevenue: "0.00", eventContribution: "0.00", staffCosts: "0.00", incurredExpenses: "0.00", expensesPaid: "0.00", directCosts: "0.00", overhead: "0.00", assetPurchases: "0.00", operatingResult: "0.00", margin: null, customerOutstanding: "0.00", supplierOutstanding: "0.00", staffOutstanding: "0.00", provisional: true, unallocatedAmount: "0.00", unallocatedCount: 0, accounts: [], movements: [], expenses: [], upcomingDues: [], expenseBreakdown: [], reconciliations: [], missingBillCount: 0 };
}
