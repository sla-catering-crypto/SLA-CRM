import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { formatDate, formatINR } from "@/lib/format/india";
import { requireOwner } from "@/lib/auth/owner";
import { loadFinanceSnapshot } from "./read-model";

function currentYearMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return { year: Number(parts.find((part) => part.type === "year")?.value ?? "2026"), month: Number(parts.find((part) => part.type === "month")?.value ?? "1") };
}

export async function FinanceDashboard({ title = "Finance", current = "Finance", searchParams }: {
  title?: string; current?: string; searchParams?: Promise<{ month?: string; year?: string; from?: string; to?: string }>;
}) {
  const now = currentYearMonth();
  const query = searchParams ? await searchParams : {};
  const year = /^20\d{2}$/.test(query.year ?? "") ? Number(query.year) : now.year;
  const month = /^(?:[1-9]|1[0-2])$/.test(query.month ?? "") ? Number(query.month) : now.month;
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const isValidDate = (value: string | undefined) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [candidateYear, candidateMonth, candidateDay] = value.split("-").map(Number);
    const candidate = new Date(Date.UTC(candidateYear, candidateMonth - 1, candidateDay));
    return candidate.getUTCFullYear() === candidateYear && candidate.getUTCMonth() === candidateMonth - 1 && candidate.getUTCDate() === candidateDay;
  };
  const customRange = isValidDate(query.from) && isValidDate(query.to) && String(query.from) <= String(query.to);
  const start = customRange ? String(query.from) : monthStart;
  const end = customRange ? String(query.to) : monthEnd;
  const { supabase } = await requireOwner();
  const [snapshot, readinessResult] = await Promise.all([loadFinanceSnapshot(supabase, start, end), supabase.rpc("get_finance_readiness")]);
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const money = (value: string) => snapshot.available ? formatINR(value) : "Unavailable";
  const monthLabel = customRange ? `${start} to ${end}` : new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${start}T12:00:00+05:30`));
  const previousDate = new Date(Date.UTC(year, month - 2, 1)); const nextDate = new Date(Date.UTC(year, month, 1));
  const previousMonth = { month: previousDate.getUTCMonth() + 1, year: previousDate.getUTCFullYear() };
  const nextMonth = { month: nextDate.getUTCMonth() + 1, year: nextDate.getUTCFullYear() };
  const moveRows: ResponsiveTableRow[] = snapshot.movements.map((movement) => ({ id: String(movement.id), searchText: `${movement.transaction_code} ${movement.movement_type} ${movement.counterparty_name ?? ""}`,
    cells: [<Link key={`move-${movement.id}`} href={`/finance/transactions/${movement.id}`}>{String(movement.transaction_code ?? "Transaction")}</Link>, formatDate(String(movement.transaction_date)), String(movement.movement_type).replaceAll("_", " "), String(movement.counterparty_name || movement.reference_number || "—"), formatINR(String(movement.amount)), String(movement.payment_method ?? "—")] }));
  const purchaseRows: ResponsiveTableRow[] = snapshot.expenses.map((expense) => ({ id: String(expense.id), searchText: `${expense.expense_code} ${expense.supplier_name_snapshot} ${expense.description} ${expense.category}`,
    cells: [<Link key={`expense-${expense.id}`} href={`/finance/expenses/${expense.id}`}>{String(expense.expense_code)}</Link>, formatDate(String(expense.purchase_date ?? expense.incurred_date)), String(expense.supplier_name_snapshot || "Miscellaneous purchase"), String(expense.description || expense.category), formatINR(String(expense.amount)), String(expense.expense_classification).replaceAll("_", " ")] }));
  const activeYear = year;
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title={title} current={current} description="Authorized ledger values, incurred costs and outstanding balances for the selected reporting month." actions={<Link href="/finance/expenses/new" className="cds--btn cds--btn--primary">Add expense</Link>} />
    {readiness?.phase5_enabled !== true ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Financial posting is locked" subtitle="Phase 5 posting stays unavailable until Phase 3.14 and Phase 4 owner acceptance pass. The database enforces this gate." /> : null}
    <div className="finance-month-toolbar"><strong>{monthLabel}</strong><div className="finance-period-controls"><nav aria-label="Report month"><Link href={`?month=${previousMonth.month}&year=${previousMonth.year}`}>Previous month</Link><Link href={`?month=${nextMonth.month}&year=${nextMonth.year}`}>Next month</Link></nav><form method="get" action={current === "Monthly Summary" ? "/finance/monthly-summary" : "/finance"}>
      <label htmlFor="finance-month">Month</label><select id="finance-month" className="cds--select-input" name="month" defaultValue={String(month)}>{Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date(Date.UTC(2026, value - 1, 1)))}</option>)}</select>
      <label htmlFor="finance-year">Year</label><select id="finance-year" className="cds--select-input" name="year" defaultValue={String(year)}>{[activeYear - 3, activeYear - 2, activeYear - 1, activeYear, activeYear + 1].map((value) => <option key={value} value={value}>{value}</option>)}</select>
      <label htmlFor="finance-from">Custom from</label><input className="cds--text-input" id="finance-from" name="from" type="date" defaultValue={customRange ? start : ""} />
      <label htmlFor="finance-to">Custom to</label><input className="cds--text-input" id="finance-to" name="to" type="date" defaultValue={customRange ? end : ""} />
      <button className="cds--btn cds--btn--secondary" type="submit">Show period</button>
    </form></div></div>
    {!snapshot.available ? <InlineNotification kind="error" lowContrast hideCloseButton title="Finance data is unavailable" subtitle={snapshot.message} /> : <>
      {snapshot.provisional ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Provisional operating result" subtitle="Session revenue excludes booking-level charges and discounts until their approved session allocation is implemented. Pending and unallocated costs remain visible." /> : null}
      <section className="summary-grid" aria-label="Monthly financial totals">
        <SummaryTile label="Opening funds" detail="Account history before the month">{money(snapshot.openingFunds)}</SummaryTile>
        <SummaryTile label="Earned revenue" detail="Completed session base charges; provisional">{money(snapshot.earnedRevenue)}</SummaryTile>
        <SummaryTile label="Customer collections">{money(snapshot.collections)}</SummaryTile>
        <SummaryTile label="Expenses incurred">{money(snapshot.incurredExpenses)}</SummaryTile>
        <SummaryTile label="Expenses paid">{money(snapshot.expensesPaid)}</SummaryTile>
        <SummaryTile label="Operating result" detail={snapshot.margin === null ? "Margin unavailable at zero revenue" : `Operating margin ${snapshot.margin}%`}>{money(snapshot.operatingResult)} <StatusTag label="Provisional" type="warm-gray" /></SummaryTile>
        <SummaryTile label="Closing funds" detail="Includes all account movements">{money(snapshot.closingFunds)}</SummaryTile>
        <SummaryTile label="Customer outstanding">{money(snapshot.customerOutstanding)}</SummaryTile>
        <SummaryTile label="Supplier outstanding">{money(snapshot.supplierOutstanding)}</SummaryTile>
        <SummaryTile label="Staff outstanding">{money(snapshot.staffOutstanding)}</SummaryTile>
        <SummaryTile label="Unallocated / pending costs" detail={`${snapshot.unallocatedCount} cost record(s)`}>{money(snapshot.unallocatedAmount)}</SummaryTile>
        <SummaryTile label="Owner contributions">{money(snapshot.ownerContributions)}</SummaryTile>
        <SummaryTile label="Owner withdrawals">{money(snapshot.ownerWithdrawals)}</SummaryTile>
      </section>
      {current === "Monthly Summary" ? <section className="finance-report-grid" aria-label="Monthly accounting sections">
        <article className="finance-report-card"><h2>A. Revenue</h2><dl><div><dt>Regular catering</dt><dd>{money(snapshot.regularRevenue)}</dd></div><div><dt>Outside Vanta</dt><dd>{money(snapshot.outsideVantaRevenue)}</dd></div><div><dt>Other approved earned charges</dt><dd>Not allocated</dd></div><div><dt>Total earned revenue</dt><dd>{money(snapshot.earnedRevenue)}</dd></div></dl></article>
        <article className="finance-report-card"><h2>B. Expenses</h2><dl>{snapshot.expenseBreakdown.map((item) => <div key={item.category}><dt>{item.category.replaceAll("_", " ")}</dt><dd>{money(item.amount)}</dd></div>)}<div><dt>Operating overhead</dt><dd>{money(snapshot.overhead)}</dd></div><div><dt>Asset purchases (tracked separately)</dt><dd>{money(snapshot.assetPurchases)}</dd></div></dl></article>
        <article className="finance-report-card"><h2>C. Profitability</h2><dl><div><dt>Event contribution</dt><dd>{money(snapshot.eventContribution)}</dd></div><div><dt>Monthly operating result</dt><dd>{money(snapshot.operatingResult)}</dd></div><div><dt>Operating margin</dt><dd>{snapshot.margin === null ? "Unavailable at zero revenue" : `${snapshot.margin}%`}</dd></div><div><dt>Unallocated or pending costs</dt><dd>{money(snapshot.unallocatedAmount)}</dd></div></dl><StatusTag label="Provisional" type="warm-gray" /><p>These management estimates are not statutory profit.</p></article>
        <article className="finance-report-card"><h2>D. Cash flow</h2><dl><div><dt>Opening funds</dt><dd>{money(snapshot.openingFunds)}</dd></div><div><dt>Customer collections</dt><dd>{money(snapshot.collections)}</dd></div><div><dt>Owner contributions</dt><dd>{money(snapshot.ownerContributions)}</dd></div><div><dt>Expense and wage payments</dt><dd>{money(snapshot.expensesPaid)}</dd></div><div><dt>Customer refunds</dt><dd>{money(snapshot.refunds)}</dd></div><div><dt>Owner withdrawals</dt><dd>{money(snapshot.ownerWithdrawals)}</dd></div><div><dt>Closing funds</dt><dd>{money(snapshot.closingFunds)}</dd></div></dl></article>
        <article className="finance-report-card"><h2>E. Outstanding</h2><dl><div><dt>Customers</dt><dd>{money(snapshot.customerOutstanding)}</dd></div><div><dt>Suppliers</dt><dd>{money(snapshot.supplierOutstanding)}</dd></div><div><dt>Staff</dt><dd>{money(snapshot.staffOutstanding)}</dd></div></dl></article>
        <article className="finance-report-card"><h2>F. Reconciliation</h2><dl><div><dt>Active accounts</dt><dd>{snapshot.accounts.length}</dd></div><div><dt>Account reconciliations</dt><dd>{snapshot.reconciliations.length}</dd></div><div><dt>Missing bills</dt><dd>{snapshot.missingBillCount}</dd></div><div><dt>Unmatched costs</dt><dd>{snapshot.unallocatedCount}</dd></div></dl><Link href="/finance/accounts">Open account reconciliations</Link></article>
      </section> : null}
      <section className="finance-section"><div className="finance-section__heading"><h2>Account balances</h2><Link href="/finance/accounts">Manage accounts and reconciliations</Link></div>
        {snapshot.accounts.length ? <div className="finance-account-grid">{snapshot.accounts.map((account) => <article className="finance-account-card" key={account.id}><h3>{account.name}</h3><p>{account.type === "cash" ? "Cash account" : "Bank account"}</p><strong>{formatINR(account.balance)}</strong></article>)}</div> : <p>No active cash or bank accounts are configured.</p>}
      </section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Quick actions</h2></div><div className="finance-quick-actions">
        <Link className="cds--btn cds--btn--primary" href="/finance/expenses/new">Add expense</Link><Link className="cds--btn cds--btn--tertiary" href="/bookings">Record customer payment</Link>
        <Link className="cds--btn cds--btn--tertiary" href="/finance/outstanding?tab=supplier">Pay supplier</Link><Link className="cds--btn cds--btn--tertiary" href="/finance/staff-payments">Pay staff</Link>
        <Link className="cds--btn cds--btn--tertiary" href="/finance/owner-transactions?kind=contribution">Owner added money</Link><Link className="cds--btn cds--btn--tertiary" href="/finance/owner-transactions?kind=withdrawal">Owner withdrew money</Link>
        <Link className="cds--btn cds--btn--tertiary" href="/finance/accounts?tab=transfer">Transfer funds</Link>
      </div></section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Recent transactions</h2><Link href="/finance/transactions">View all transactions</Link></div>
        {moveRows.length ? <ResponsiveDataTable label="Recent finance transactions" headers={["Transaction ID", "Date", "Type", "Counterparty or reference", "Amount", "Method"]} rows={moveRows} pageSize={10} searchable priorityColumns={[0, 2]} monetaryColumns={[4]} /> : <div className="empty-state"><h3>No transactions in this month</h3><p>Confirmed customer receipts, settlements and owner movements will appear here.</p></div>}
      </section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Recent purchases</h2><Link href="/finance/expenses">View all expenses</Link></div>
        {purchaseRows.length ? <ResponsiveDataTable label="Recent purchases" headers={["Expense ID", "Purchase date", "Supplier", "Description", "Amount", "Classification"]} rows={purchaseRows} pageSize={10} searchable priorityColumns={[0, 2]} monetaryColumns={[4]} /> : <div className="empty-state"><h3>No purchase records in this month</h3><p>Record the first expense when posting is available.</p></div>}
      </section>
      <section className="finance-section"><div className="finance-section__heading"><h2>Upcoming supplier payments</h2><Link href="/finance/outstanding?tab=supplier">Review supplier dues</Link></div>
        {snapshot.upcomingDues.length ? <ul className="finance-due-list">{snapshot.upcomingDues.map((expense) => <li key={String(expense.id)}><Link href={`/finance/expenses/${expense.id}`}>{String(expense.expense_code)} · {String(expense.supplier_name_snapshot || "Supplier")}</Link><span>{formatDate(String(expense.due_date))}</span><strong>{formatINR(String(expense.amount))}</strong></li>)}</ul> : <p>No supplier payments are due in the selected month.</p>}
      </section>
    </>}
  </div></PageContainer>;
}
