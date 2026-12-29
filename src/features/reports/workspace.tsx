import { ReportPeriodFilter } from "./period-filter";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { PageActionsMenu } from "@/components/page-actions-menu";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import { loadFinanceSnapshot } from "@/features/finance/read-model";
import { loadMonthlyFinanceSeries, loadReportDataset, type ReportRow } from "./read-model";
import { resolveReportRange } from "./range";
import { AnalyticsCharts, type ChartPoint } from "./analytics-charts";

export type ReportKind = "overview" | "events" | "monthly" | "customers" | "expenses" | "staff" | "outstanding" | "cash-flow";
type SearchParams = Promise<{ preset?: string; from?: string; to?: string }>;
const pages: Array<[ReportKind, string, string]> = [
  ["overview", "Overview", "/reports"], ["events", "Events", "/reports/events"], ["monthly", "Monthly", "/reports/monthly"],
  ["customers", "Customers", "/reports/customers"], ["expenses", "Expenses", "/reports/expenses"], ["staff", "Staff", "/reports/staff"],
  ["outstanding", "Outstanding", "/reports/outstanding"], ["cash-flow", "Cash flow", "/reports/cash-flow"],
];
const titleByKind: Record<ReportKind, string> = { overview: "Business overview", events: "Event profitability", monthly: "Monthly report", customers: "Customer analysis", expenses: "Expense analysis", staff: "Staff report", outstanding: "Outstanding balances", "cash-flow": "Cash flow" };
const select = (row: ReportRow, key: string, fallback = "") => row[key] === null || row[key] === undefined ? fallback : String(row[key]);
const shiftMonth = (date: string, offset: number) => { const [year, month] = date.split("-").map(Number); const value = new Date(Date.UTC(year, month - 1 + offset, 1)); return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}`; };
function moneyNumber(amount: string) { return Number(new Decimal(amount).toFixed(2)); }

async function monthlySeries(supabase: Awaited<ReturnType<typeof requireOwner>>["supabase"], end: string) {
  const series = await loadMonthlyFinanceSeries(supabase, end);
  return {
    ...series,
    expenses: [], bookingTypes: [], outstanding: [],
  };
}

function Table({ title, headers, rows, empty }: { title: string; headers: string[]; rows: Array<Array<string>>; empty: string }) {
  return <section className="report-table-section"><h2>{title}</h2>{rows.length ? <ResponsiveDataTable label={title} headers={headers} rows={rows.map((cells, index) => ({ id: `${title}-${index}`, cells }))} priorityColumns={[0, 1]} pageSize={20} /> : <p className="empty-state">{empty}</p>}</section>;
}

function reportRows(kind: ReportKind, dataset: Awaited<ReturnType<typeof loadReportDataset>>, start: string, end: string) {
  if (kind === "events") return dataset.eventProfitability.map((event) => [event.code, event.customer, formatDate(event.date), event.bookingType === "outside_vanta" ? "Outside Vanta" : "Regular catering", formatINR(event.service.toFixed(2)), formatINR(event.ingredient.toFixed(2)), formatINR(event.staff.toFixed(2)), formatINR(event.transport.toFixed(2)), formatINR(event.other.toFixed(2)), formatINR(event.contribution.toFixed(2)), event.margin === null ? "Unavailable" : `${event.margin}%`, event.costStatus]);
  if (kind === "customers") return dataset.customerBalances.map((customer) => [customer.name, String(customer.bookings), String(customer.completed), customer.lastEvent ? formatDate(customer.lastEvent) : "—", formatINR(customer.periodCollections.toFixed(2)), formatINR(customer.outstanding.toFixed(2)), customer.bookings > 1 ? "Repeat" : "First booking"]);
  if (kind === "expenses") return dataset.expenses.filter((expense) => String(expense.incurred_date) >= start && String(expense.incurred_date) <= end).map((expense) => [select(expense, "expense_code"), formatDate(select(expense, "incurred_date")), select(expense, "category", "Other"), select(expense, "supplier_name_snapshot", "Unassigned"), select(expense, "expense_classification").replaceAll("_", " "), formatINR(select(expense, "amount", "0.00")), select(expense, "description")]);
  if (kind === "staff") return dataset.staffBalances.map((staff) => [`${staff.name} · ${staff.id.slice(0, 8)}`, String(staff.workdays), String(staff.events), formatINR(staff.incurred), formatINR(staff.paid), formatINR(staff.pending)]);
  if (kind === "cash-flow") return dataset.movements.filter((movement) => String(movement.transaction_date) >= start && String(movement.transaction_date) <= end && !["internal_transfer_in", "internal_transfer_out"].includes(String(movement.movement_type))).map((movement) => [select(movement, "transaction_code"), formatDate(select(movement, "transaction_date")), select(movement, "movement_type").replaceAll("_", " "), select(movement, "counterparty_name", "—"), formatINR(select(movement, "amount", "0.00")), select(movement, "payment_method", "—")]);
  return [];
}

export async function ReportWorkspace({ kind, searchParams }: { kind: ReportKind; searchParams: SearchParams }) {
  const query = await searchParams;
  const range = resolveReportRange(query.preset, query.from, query.to);
  const { supabase } = await requireOwner();
  const dataset = await loadReportDataset(supabase, range.start, range.end);
  const snapshot = dataset.snapshot;
  const exportUrl = (type: string) => `/api/reports/export?type=${type}&from=${range.start}&to=${range.end}`;
  const xlsxUrl = (type: string) => `/api/reports/export/xlsx?type=${type}&from=${range.start}&to=${range.end}`;
  let charts: Record<string, ChartPoint[]> | null = null;
  let chartWarning: string | null = null;
  if (kind === "overview") {
    const series = await monthlySeries(supabase, range.end);
    chartWarning = series.unavailable;
    const points = (rows: Array<{ group: string; key: string; value: number; exact: string }>) => rows as ChartPoint[];
    const seriesCharts = { revenue: series.revenue, collectionsExpenses: series.collectionsExpenses, operatingResult: series.operatingResult, completed: series.completed, cashFlow: series.cashFlow, expenses: series.expenses };
    const regular = new Set(dataset.sessions.filter((session) => bookingType(dataset.bookings, String(session.booking_id)) === "regular").map((session) => String(session.booking_id))).size;
    const outside = new Set(dataset.sessions.filter((session) => bookingType(dataset.bookings, String(session.booking_id)) === "outside_vanta").map((session) => String(session.booking_id))).size;
    charts = { ...seriesCharts, revenue: points(series.revenue), collectionsExpenses: points(series.collectionsExpenses), operatingResult: points(series.operatingResult), completed: points(series.completed), cashFlow: points(series.cashFlow),
      expenses: points(snapshot.expenseBreakdown.map((item) => ({ group: item.category, key: item.category.replaceAll("_", " "), value: moneyNumber(item.amount), exact: item.amount }))),
      bookingTypes: points([{ group: "Regular catering", key: "Regular catering", value: regular, exact: String(regular) }, { group: "Outside Vanta", key: "Outside Vanta", value: outside, exact: String(outside) }]),
      outstanding: points([{ group: "Customer receivables", key: "Customer receivables", value: moneyNumber(snapshot.customerOutstanding), exact: snapshot.customerOutstanding }, { group: "Supplier payables", key: "Supplier payables", value: moneyNumber(snapshot.supplierOutstanding), exact: snapshot.supplierOutstanding }, { group: "Staff payables", key: "Staff payables", value: moneyNumber(snapshot.staffOutstanding), exact: snapshot.staffOutstanding }]) };
  }
  const summary = kind === "overview" ? [
    ["Total customers", String(dataset.customers.length), "Owner-visible customer records"], ["Bookings", String(new Set(dataset.sessions.map((session) => String(session.booking_id))).size), "Bookings with meal sessions in selected period"],
    ["Regular catering", String(new Set(dataset.sessions.filter((session) => bookingType(dataset.bookings, String(session.booking_id)) === "regular").map((session) => String(session.booking_id))).size), "Bookings in selected period"],
    ["Outside Vanta", String(new Set(dataset.sessions.filter((session) => bookingType(dataset.bookings, String(session.booking_id)) === "outside_vanta").map((session) => String(session.booking_id))).size), "Bookings in selected period"],
    ["Completed events", String(new Set(dataset.sessions.filter((session) => session.session_status === "completed" || bookingStatus(dataset.bookings, String(session.booking_id)) === "completed").map((session) => String(session.booking_id))).size), "Bookings with completed sessions"],
    ["Cancelled events", String(new Set(dataset.sessions.filter((session) => session.session_status === "cancelled" || bookingStatus(dataset.bookings, String(session.booking_id)) === "cancelled").map((session) => String(session.booking_id))).size), "Bookings cancelled in this service range"],
    ["Plates served", dataset.sessions.reduce((sum, session) => sum + Number(session.served_plates ?? 0), 0).toLocaleString("en-IN"), "Actual served count"],
    ["Earned revenue", formatINR(snapshot.earnedRevenue), "Completed session base charges; provisional"], ["Customer collections", formatINR(snapshot.collections), "Posted customer receipts in period"],
    ["Direct expenses", formatINR(snapshot.directCosts), "Costs allocated to completed sessions"], ["Operating overhead", formatINR(snapshot.overhead), "Incurred general operating expense"],
    ["Operating result", formatINR(snapshot.operatingResult), "Provisional under current allocation policy"], ["Customer outstanding", formatINR(snapshot.customerOutstanding), "As of report end date"],
    ["Supplier outstanding", formatINR(snapshot.supplierOutstanding), "As of report end date"], ["Staff outstanding", formatINR(snapshot.staffOutstanding), "As of report end date"],
  ] as Array<[string, string, string]> : [];
  const tableData = reportRows(kind, dataset, range.start, range.end);
  const tableHeaders: Record<ReportKind, string[]> = { overview: [], events: ["Booking", "Customer", "Event date", "Type", "Service charge", "Ingredient costs", "Staff costs", "Transportation", "Other direct costs", "Contribution", "Margin", "Cost status"], monthly: [], customers: ["Customer", "Bookings", "Completed", "Most recent event", "Collections in period", "Outstanding", "Relationship"], expenses: ["Expense", "Date", "Category", "Supplier", "Classification", "Amount", "Description"], staff: ["Worker / assignment", "Workdays", "Assigned events", "Incurred wages", "Paid wages", "Pending wages"], outstanding: [], "cash-flow": ["Transaction", "Date", "Type", "Counterparty", "Amount", "Method"] };
  const reportCsvType: Record<ReportKind, string> = { overview: "monthly-summaries", events: "event-profitability", monthly: "monthly-summaries", customers: "customers", expenses: "expenses", staff: "staff-payments", outstanding: "outstanding-balances", "cash-flow": "transaction-history" };
  return <PageContainer className="reports-page"><div className="booking-page__column">
    <PageHeader title={titleByKind[kind]} current={kind === "overview" ? "Reports" : `Reports · ${titleByKind[kind]}`} description={`${formatDate(range.start)} to ${formatDate(range.end)} · INR · Asia/Kolkata`} actions={<PageActionsMenu primary={{ label: "Export CSV", href: exportUrl(reportCsvType[kind]), download: true }} secondary={[{ label: "Export XLSX", href: xlsxUrl(reportCsvType[kind]), download: true }, { label: "Export PDF", href: `/api/reports/pdf?from=${range.start}&to=${range.end}&kind=${kind}`, download: true }]} />} />
    {dataset.unavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Report data is unavailable" subtitle={dataset.unavailable} /> : null}
    {snapshot.provisional ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Provisional financial results" subtitle="Booking-level charges and discounts do not yet have an approved session allocation. Direct cost completeness and event contribution are marked provisional; historical values are not estimated." /> : null}
    <nav className="report-section-nav" aria-label="Report sections">{pages.map(([page, label, href]) => <Link aria-current={page === kind ? "page" : undefined} key={page} href={`${href}?preset=${range.preset}&from=${range.start}&to=${range.end}`}>{label}</Link>)}</nav>
    <ReportPeriodFilter preset={range.preset} start={range.start} end={range.end} />
    {kind === "overview" ? <>
      <section className="summary-grid" aria-label="Business report totals">{summary.map(([label, value, detail]) => <SummaryTile key={label} label={label} detail={detail}>{value}</SummaryTile>)}</section>
      {chartWarning ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Some chart history is unavailable" subtitle={chartWarning} /> : null}
      <AnalyticsCharts charts={charts ?? {}} />
    </> : null}
    {kind === "monthly" ? <MonthlyReport snapshot={snapshot} movements={dataset.movements} expenses={dataset.expenses} supabase={supabase} start={range.start} end={range.end} /> : null}
    {kind === "expenses" ? <ExpenseSummary dataset={dataset} start={range.start} end={range.end} /> : null}
    {kind === "cash-flow" ? <section className="summary-grid" aria-label="Cash flow totals"><SummaryTile label="Customer receipts">{formatINR(snapshot.collections)}</SummaryTile><SummaryTile label="Owner contributions">{formatINR(snapshot.ownerContributions)}</SummaryTile><SummaryTile label="Expenses paid">{formatINR(snapshot.expensesPaid)}</SummaryTile><SummaryTile label="Owner withdrawals">{formatINR(snapshot.ownerWithdrawals)}</SummaryTile><SummaryTile label="Refunds">{formatINR(snapshot.refunds)}</SummaryTile></section> : null}
    {kind === "outstanding" ? <section className="summary-grid" aria-label="Separate outstanding balances"><SummaryTile label="Customer receivables">{formatINR(snapshot.customerOutstanding)}</SummaryTile><SummaryTile label="Customer credits">{formatINR(dataset.customerBalances.reduce((total, row) => total.plus(row.credit), new Decimal(0)).toFixed(2))}</SummaryTile><SummaryTile label="Supplier payables">{formatINR(snapshot.supplierOutstanding)}</SummaryTile><SummaryTile label="Staff payables">{formatINR(snapshot.staffOutstanding)}</SummaryTile><SummaryTile label="Posted refunds in period">{formatINR(snapshot.refunds)}</SummaryTile></section> : null}
    {kind === "outstanding" ? <Table title="Customer receivables and credits" headers={["Customer", "Bookings", "Collections", "Receivable", "Credit"]} rows={dataset.customerBalances.filter((row) => row.outstanding.gt(0) || row.credit.gt(0)).map((row) => [row.name, String(row.bookings), formatINR(row.collections.toFixed(2)), formatINR(row.outstanding.toFixed(2)), formatINR(row.credit.toFixed(2))])} empty="No customer receivables or credits are visible for this range." /> : null}
    {kind === "outstanding" ? <p className="report-note">Pending refund requests are not exposed by the installed finance read model, so this report does not infer or show a pending-refund balance.</p> : null}
    {tableHeaders[kind].length ? <Table title={titleByKind[kind]} headers={tableHeaders[kind]} rows={tableData} empty="No authorized records match this date range." /> : null}
  </div></PageContainer>;
}

function bookingType(bookings: ReportRow[], id: string) { return bookings.find((booking) => String(booking.id) === id)?.booking_type === "outside_vanta" ? "outside_vanta" : "regular"; }
function bookingStatus(bookings: ReportRow[], id: string) { return String(bookings.find((booking) => String(booking.id) === id)?.booking_status ?? ""); }

async function MonthlyReport({ snapshot, movements, expenses, supabase, start, end }: { snapshot: Awaited<ReturnType<typeof loadFinanceSnapshot>>; movements: ReportRow[]; expenses: ReportRow[]; supabase: Awaited<ReturnType<typeof requireOwner>>["supabase"]; start: string; end: string }) {
  const startMonth = shiftMonth(start, -1);
  const previousStart = `${startMonth}-01`;
  const [year, month] = startMonth.split("-").map(Number);
  const previousEnd = `${startMonth}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;
  const previous = await loadFinanceSnapshot(supabase, previousStart, previousEnd);
  const supplierPayments = sumPostedMovement(movements, "supplier_payment", start, end);
  const salaryPayments = sumPostedMovement(movements, "staff_salary_payment", start, end);
  const supplierPurchases = expenses.filter((expense) => expense.source_type === "supplier_purchase" && String(expense.incurred_date) >= start && String(expense.incurred_date) <= end).reduce((total, expense) => total.plus(new Decimal(String(expense.amount ?? 0))), new Decimal(0));
  const rows = [
    ["Opening funds", formatINR(snapshot.openingFunds)], ["Customer receipts", formatINR(snapshot.collections)], ["Earned revenue", formatINR(snapshot.earnedRevenue)],
    ["Supplier purchases incurred", formatINR(supplierPurchases.toFixed(2))], ["Supplier payments", formatINR(supplierPayments)], ["Staff wages paid", formatINR(salaryPayments)],
    ["Customer outstanding", formatINR(snapshot.customerOutstanding)], ["Supplier outstanding", formatINR(snapshot.supplierOutstanding)], ["Staff outstanding", formatINR(snapshot.staffOutstanding)],
    ["Operating overhead", formatINR(snapshot.overhead)], ["Owner contributions", formatINR(snapshot.ownerContributions)], ["Owner withdrawals", formatINR(snapshot.ownerWithdrawals)],
    ["Monthly operating result", formatINR(snapshot.operatingResult)], ["Closing funds", formatINR(snapshot.closingFunds)],
  ];
  return <><section className="summary-grid"><SummaryTile label="Opening funds">{formatINR(snapshot.openingFunds)}</SummaryTile><SummaryTile label="Closing funds">{formatINR(snapshot.closingFunds)}</SummaryTile><SummaryTile label="Operating result" detail="Provisional; see allocation note">{formatINR(snapshot.operatingResult)}</SummaryTile><SummaryTile label="Previous period result">{previous.available ? formatINR(previous.operatingResult) : "Unavailable"}</SummaryTile></section><Table title={`Monthly accounting · ${formatDate(start)} to ${formatDate(end)}`} headers={["Measure", "Amount"]} rows={rows} empty="No monthly summary." /><p className="report-note">Closing funds include the signed ledger movement history. Transfers net across the consolidated accounts. Operating result excludes owner movements and remains provisional under the documented revenue allocation rule.</p></>;
}

function sumPostedMovement(movements: ReportRow[], type: string, start: string, end: string) {
  const byId = new Map(movements.map((movement) => [String(movement.id), movement]));
  return movements.filter((movement) => String(movement.transaction_date) >= start && String(movement.transaction_date) <= end).reduce((total, movement) => {
    if (movement.movement_type === type) return total.plus(new Decimal(String(movement.amount ?? 0)));
    const original = movement.movement_type === "reversal" ? byId.get(String(movement.original_transaction_id)) : undefined;
    return original?.movement_type === type ? total.minus(new Decimal(String(movement.amount ?? 0))) : total;
  }, new Decimal(0)).toFixed(2);
}

function ExpenseSummary({ dataset, start, end }: { dataset: Awaited<ReturnType<typeof loadReportDataset>>; start: string; end: string }) {
  const rows = dataset.expenses.filter((expense) => String(expense.incurred_date) >= start && String(expense.incurred_date) <= end);
  const byCategory = new Map<string, Decimal>();
  const bySupplier = new Map<string, Decimal>();
  for (const expense of rows) {
    const amount = new Decimal(String(expense.amount ?? 0));
    const category = String(expense.category ?? "Other");
    const supplier = String(expense.supplier_name_snapshot ?? "No supplier snapshot");
    byCategory.set(category, (byCategory.get(category) ?? new Decimal(0)).plus(amount));
    bySupplier.set(supplier, (bySupplier.get(supplier) ?? new Decimal(0)).plus(amount));
  }
  return <><section className="summary-grid"><SummaryTile label="Incurred expenses">{formatINR(rows.reduce((sum, row) => sum.plus(String(row.amount ?? 0)), new Decimal(0)).toFixed(2))}</SummaryTile><SummaryTile label="Allocated direct costs">{formatINR(dataset.snapshot.directCosts)}</SummaryTile><SummaryTile label="Operating overhead">{formatINR(dataset.snapshot.overhead)}</SummaryTile><SummaryTile label="Unallocated costs">{formatINR(dataset.snapshot.unallocatedAmount)}</SummaryTile></section><div className="finance-report-grid"><Table title="Category totals" headers={["Category", "Amount"]} rows={[...byCategory].map(([name, amount]) => [name, formatINR(amount.toFixed(2))])} empty="No expense categories in this period." /><Table title="Supplier totals" headers={["Supplier", "Amount"]} rows={[...bySupplier].map(([name, amount]) => [name, formatINR(amount.toFixed(2))])} empty="No supplier amounts in this period." /></div></>;
}
