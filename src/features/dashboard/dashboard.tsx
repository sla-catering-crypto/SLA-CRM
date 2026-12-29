import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification, ProgressBar, Tag } from "@carbon/react";
import { PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireActiveProfile, requireOwner, requirePermission } from "@/lib/auth/owner";
import { AdminRoleDashboard, StaffRoleDashboard } from "@/features/dashboard/role-dashboard";
import { PerformanceChart } from "@/features/dashboard/performance-chart";
import { formatDate, formatINR, formatTime } from "@/lib/format/india";
import { calculateBudget, formatPercent } from "@/features/budgets/calculations";
import { loadDashboardFinanceSummary } from "@/features/dashboard/read-model";
import { DashboardPeriodFilter } from "./period-filter";
import { dashboardActivityErrors } from "./activity-errors";
import { loadDashboardCompletionCount } from "./activity-queries";

function istDateKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function istBoundary(date: string) { return `${date}T00:00:00+05:30`; }

function periodValues(now: Date, query: { month?: string; year?: string }) {
  const today = istDateKey(now);
  const currentMonth = Number(today.slice(5, 7));
  const currentYear = Number(today.slice(0, 4));
  const parsedMonth = Number(query.month);
  const parsedYear = Number(query.year);
  const month = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : currentMonth;
  const year = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : currentYear;
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const label = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${start}T12:00:00+05:30`));
  return { today, currentMonth, currentYear, month, year, start, end, label };
}

function relation<T>(value: T | T[] | null | undefined): T | null { return Array.isArray(value) ? value[0] ?? null : value ?? null; }

export async function Dashboard({ searchParams }: { searchParams?: Promise<{ month?: string; year?: string }> }) {
  const identity = await requireActiveProfile();
  if (identity.profile.role_code === "admin") return <AdminRoleDashboard />;
  if (identity.profile.role_code === "staff") return <StaffRoleDashboard />;
  const accountantView = identity.profile.role_code === "accountant";
  if (accountantView) await requirePermission("dashboard.financial_summary");
  else await requireOwner();

  const query = searchParams ? await searchParams : {};
  const period = periodValues(new Date(), query);
  const now = new Date();
  const tomorrowDate = new Date(`${period.today}T00:00:00+05:30`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrow = istDateKey(tomorrowDate);
  const nextWeekDate = new Date(`${period.today}T00:00:00+05:30`);
  nextWeekDate.setUTCDate(nextWeekDate.getUTCDate() + 7);
  const nextWeek = istDateKey(nextWeekDate);
  const { supabase } = identity;
  const [todayResult, upcomingResult, completionResult, bookingResult, snapshot, budgetResult] = await Promise.all([
    supabase.from("booking_sessions").select("id,session_name,meal_type,starts_at,ends_at,bookings!inner(id,booking_code,booking_status,booking_type,default_venue,customers(full_name))")
      .gte("starts_at", istBoundary(period.today)).lt("starts_at", istBoundary(tomorrow)).eq("session_status", "scheduled").eq("bookings.booking_status", "confirmed").order("starts_at").limit(6),
    supabase.from("booking_sessions").select("id,session_name,meal_type,starts_at,bookings!inner(id,booking_code,booking_status,booking_type,customers(full_name))")
      .gte("starts_at", istBoundary(tomorrow)).lt("starts_at", istBoundary(nextWeek)).eq("session_status", "scheduled").eq("bookings.booking_status", "confirmed").order("starts_at").limit(18),
    loadDashboardCompletionCount(supabase, now),
    supabase.from("bookings").select("id,booking_code,function_type,booking_type,booking_status,created_at,customers(full_name)").order("created_at", { ascending: false }).limit(5),
    loadDashboardFinanceSummary(supabase, period.start, period.end, accountantView),
    accountantView ? Promise.resolve({ data: null, error: null }) : supabase.rpc("get_monthly_budget_summary", { p_year: period.year, p_month: period.month }),
  ]);

  if (budgetResult.error) {
    const code = budgetResult.error.code || "unknown";
    console.error(`[dashboard] Monthly budget summary RPC failed (${code}): ${budgetResult.error.message}`);
  }

  const todayRows: ResponsiveTableRow[] = (todayResult.data ?? []).map((session) => {
    const booking = relation(session.bookings);
    const customer = relation(booking?.customers);
    const href = booking ? `${booking.booking_type === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${booking.id}` : "/bookings";
    return { id: session.id, cells: [<Link key={`${session.id}-booking`} href={href}>{booking?.booking_code ?? "Unavailable"}</Link>, customer?.full_name ?? "Customer unavailable", session.session_name || session.meal_type.replaceAll("_", " "), formatTime(session.starts_at), booking?.default_venue ?? ""] };
  });
  const upcomingByBooking = new Map<string, ResponsiveTableRow>();
  for (const session of upcomingResult.data ?? []) {
    const booking = relation(session.bookings);
    if (!booking || upcomingByBooking.has(booking.id)) continue;
    const customer = relation(booking?.customers);
    const href = `${booking.booking_type === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${booking.id}`;
    upcomingByBooking.set(booking.id, { id: booking.id, cells: [<Link key={`${booking.id}-upcoming`} href={href}>{booking.booking_code}</Link>, customer?.full_name ?? "Customer unavailable", session.session_name || session.meal_type.replaceAll("_", " "), formatDate(session.starts_at), formatTime(session.starts_at)] });
    if (upcomingByBooking.size === 6) break;
  }
  const upcomingRows = [...upcomingByBooking.values()];
  const bookings = (bookingResult.data ?? []).map((booking) => {
    const customer = relation(booking.customers);
    return {
      id: booking.id,
      searchText: `${booking.booking_code} ${customer?.full_name ?? ""} ${booking.function_type}`,
      cells: [<Link key={`${booking.id}-link`} href={`${booking.booking_type === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${booking.id}`}>{booking.booking_code}</Link>, customer?.full_name ?? "Customer unavailable", booking.function_type, formatDate(booking.created_at), <Tag key={`${booking.id}-status`} type={booking.booking_status === "confirmed" ? "green" : booking.booking_status === "draft" ? "warm-gray" : "blue"}>{booking.booking_status.replaceAll("_", " ")}</Tag>],
    };
  });
  const movements: ResponsiveTableRow[] = snapshot.movements.slice(0, 5).map((movement) => ({
    id: String(movement.id),
    searchText: `${movement.transaction_code ?? ""} ${movement.movement_type ?? ""} ${movement.counterparty_name ?? ""}`,
    cells: [<Link key={`transaction-${movement.id}`} href={`/finance/transactions/${movement.id}`}>{String(movement.transaction_code ?? "Transaction")}</Link>, formatDate(String(movement.transaction_date)), String(movement.movement_type ?? "").replaceAll("_", " "), formatINR(String(movement.amount ?? "0.00"))],
  }));
  const budget = budgetResult.data as { configured: boolean; budget_total: string | null; incurred_total: string; paid_total: string; pending_total: string; remaining: string | null; categories: Array<{ category_id: string | null; label: string; allocated: string; incurred: string }> } | null;
  const budgetCalc = budget?.configured ? calculateBudget({ configured: true, total: budget.budget_total, incurred: budget.incurred_total, paid: budget.paid_total }) : null;
  const budgetWarnings = budget?.categories.filter((category) => {
    const result = calculateBudget({ configured: true, total: category.allocated, incurred: category.incurred, paid: "0" });
    return ["approaching-limit", "critical", "exhausted", "overspent"].includes(result.status);
  }) ?? [];
  const activityErrors = dashboardActivityErrors([
    { label: "Today's sessions", request: "booking_sessions.today", error: todayResult.error },
    { label: "Upcoming sessions", request: "booking_sessions.upcoming", error: upcomingResult.error },
    { label: "Completion reviews", request: "booking_sessions.overdue_count", error: completionResult.error },
    { label: "Recent bookings", request: "bookings.recent", error: bookingResult.error },
  ]);
  for (const issue of activityErrors) console.error("[dashboard.activity]", { request: issue.request, code: issue.code });
  const actions: Array<{ label: string; detail: string; href: string }> = [];
  if (!completionResult.error && (completionResult.count ?? 0) > 0) actions.push({ label: `${completionResult.count} sessions need review`, detail: "Past scheduled sessions", href: "/calendar" });
  if (snapshot.available && new Decimal(snapshot.customerOutstanding).gt(0)) actions.push({ label: "Customer payments due", detail: formatINR(snapshot.customerOutstanding), href: "/finance/outstanding?tab=customer" });
  if (snapshot.available && new Decimal(snapshot.staffOutstanding).gt(0)) actions.push({ label: "Staff wages pending", detail: formatINR(snapshot.staffOutstanding), href: "/outside-vanta/staff-payments" });
  if (snapshot.available && new Decimal(snapshot.supplierOutstanding).gt(0)) actions.push({ label: "Supplier bills due", detail: formatINR(snapshot.supplierOutstanding), href: "/finance/outstanding?tab=supplier" });
  for (const category of budgetWarnings.slice(0, 3)) actions.push({ label: `Budget warning: ${category.label}`, detail: `${formatINR(category.incurred)} incurred`, href: "/budgets" });

  return <PageContainer className="dashboard-page"><div className="dashboard-page__column">
    <PageHeader title={accountantView ? "Accounting dashboard" : "Dashboard"} current="Dashboard" />
    <DashboardPeriodFilter label={period.label} month={period.month} year={period.year} currentYear={period.currentYear} />
    {activityErrors.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Some activity is unavailable" subtitle={`Could not load: ${activityErrors.map((issue) => `${issue.label} (${issue.code})`).join(", ")}. Other available sections remain visible. Retry or share these references with the administrator.`} /> : null}

    <section className="summary-grid dashboard-financial-metrics" aria-label={`${period.label} financial summary`}>
      <SummaryTile label="Earned revenue" definition="Value of completed meal sessions in the selected month. Booking-level charges and discounts remain excluded until their allocation is approved.">
        {snapshot.available ? <>{formatINR(snapshot.earnedRevenue)} <Tag type="warm-gray">Provisional</Tag></> : "Unavailable"}
      </SummaryTile>
      <SummaryTile label="Operating expenses" definition="Expenses incurred during the selected month, including eligible staff wage costs.">
        {snapshot.available ? formatINR(snapshot.incurredExpenses) : "Unavailable"}
      </SummaryTile>
      <SummaryTile label="Operating result" definition="Current provisional revenue less allocated direct costs and overhead. Unallocated costs are reported separately.">
        {snapshot.available ? <>{formatINR(snapshot.operatingResult)} <Tag type="warm-gray">Provisional</Tag></> : "Unavailable"}
      </SummaryTile>
      <SummaryTile label="Customer outstanding" definition="Confirmed booking balances due as of the selected period end. Customer credit is not counted as revenue.">
        {snapshot.available ? formatINR(snapshot.customerOutstanding) : "Unavailable"}
      </SummaryTile>
    </section>

    <section className="dashboard-performance-grid" aria-label="Business performance and monthly budget">
      <PerformanceChart period={period.label} available={snapshot.available} measures={[
        { label: "Earned revenue", amount: snapshot.earnedRevenue },
        { label: "Operating expenses", amount: snapshot.incurredExpenses },
      ]} />
      {!accountantView ? <section className="dashboard-panel dashboard-budget-panel" aria-labelledby="dashboard-budget-title">
        <div className="dashboard-panel__heading"><h2 id="dashboard-budget-title">Monthly budget</h2><Link href="/budgets">View budget</Link></div>
        {budgetResult.error || !budget ? <p className="dashboard-panel__empty">Budget data is unavailable.</p> : !budget.configured ? <p className="dashboard-panel__empty">No budget set for this month.</p> : <>
          <p className="dashboard-budget-panel__total">{formatINR(budget.incurred_total)} <span>of {formatINR(budget.budget_total ?? "0.00")}</span></p>
          <ProgressBar label="Budget used" value={budgetCalc?.utilizationPercent === null || budgetCalc?.utilizationPercent === undefined ? 0 : Math.min(100, Number(budgetCalc.utilizationPercent))} max={100} helperText={formatPercent(budgetCalc?.utilizationPercent ?? null)} status={budgetCalc?.status === "overspent" ? "error" : budgetCalc?.status === "exhausted" ? "finished" : "active"} />
          {budget.remaining !== null ? <p className="dashboard-budget-panel__remaining">{budgetCalc?.status === "overspent" ? "Over budget" : "Remaining"}: {formatINR(budget.remaining)}</p> : null}
        </>}
      </section> : null}
    </section>

    <section className="dashboard-operational-grid" aria-label="Operations">
      <section className="dashboard-panel" aria-labelledby="dashboard-today-title">
        <div className="dashboard-panel__heading"><h2 id="dashboard-today-title">Today&apos;s events</h2><Link href="/calendar">Calendar</Link></div>
        {todayRows.length ? <ResponsiveDataTable label="Today’s confirmed meal sessions" headers={["Booking", "Customer", "Session", "Time", "Venue"]} rows={todayRows} pageSize={5} priorityColumns={[0, 2]} /> : <p className="dashboard-panel__empty">{todayResult.error ? "Event data is unavailable." : "No events scheduled today."}</p>}
        <div className="dashboard-panel__subheading"><h3>Upcoming bookings</h3><Link href="/bookings">View all</Link></div>
        {upcomingRows.length ? <ResponsiveDataTable label="Upcoming confirmed bookings" headers={["Booking", "Customer", "Session", "Date", "Time"]} rows={upcomingRows} pageSize={5} priorityColumns={[0, 2]} /> : <p className="dashboard-panel__empty">{upcomingResult.error ? "Booking data is unavailable." : "No bookings in the next seven days."}</p>}
      </section>
      {actions.length ? <section className="dashboard-panel dashboard-action-panel" aria-labelledby="dashboard-actions-title">
        <div className="dashboard-panel__heading"><h2 id="dashboard-actions-title">Action required</h2><Tag type="red">{actions.length}</Tag></div>
        <ul>{actions.map((action) => <li key={`${action.href}:${action.label}`}><Link href={action.href}><span>{action.label}</span><small>{action.detail}</small></Link></li>)}</ul>
      </section> : null}
    </section>

    <section className="dashboard-recent-grid" aria-label="Recent records">
      <section className="dashboard-panel"><div className="dashboard-panel__heading"><h2>Recent transactions</h2><Link href="/finance/transactions">View all</Link></div>
        {snapshot.available && movements.length ? <ResponsiveDataTable label="Recent transactions" headers={["Transaction", "Date", "Type", "Amount"]} rows={movements} pageSize={5} monetaryColumns={[3]} priorityColumns={[0, 2]} /> : <p className="dashboard-panel__empty">{snapshot.available ? "No transactions in this month." : "Transaction data is unavailable."}</p>}
      </section>
      <section className="dashboard-panel"><div className="dashboard-panel__heading"><h2>Recent bookings</h2><Link href="/bookings">View all</Link></div>
        {bookingResult.error ? <p className="dashboard-panel__empty">Booking data is unavailable.</p> : bookings.length ? <ResponsiveDataTable label="Recent bookings" headers={["Booking", "Customer", "Event", "Created", "Status"]} rows={bookings} pageSize={5} priorityColumns={[0, 1]} /> : <p className="dashboard-panel__empty">No bookings yet.</p>}
      </section>
    </section>
  </div></PageContainer>;
}
