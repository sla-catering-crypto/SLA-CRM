import { Select, SelectItem, Tag } from "@carbon/react";
import { NewBookingAction } from "@/features/bookings/new-booking-action";
import { FinancialAmount } from "@/components/financial-amount";
import { PageContainer, PageHeader, StatusTag, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { demoEvents, demoExpenses, demoPayments, demoSummary, demoUpcoming } from "./demo-data";
import { formatDate } from "@/lib/format/india";

const currentMonth = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date());

export function Dashboard() {
  const summaryRows = demoSummary.map((item) => ({ ...item }));
  const monthValue = "current";

  return <PageContainer className="dashboard-page">
    <div className="dashboard-page__column">
      <PageHeader
        title="Dashboard"
        current="Dashboard"
        description="A clear view of catering work and the next actions. All figures and records on this screen are synthetic demonstration data."
        actions={<NewBookingAction />}
      />
      <div className="demo-banner" role="note">
        <Tag type="blue">Demonstration data</Tag>
        <span>Nothing on this dashboard represents Sri Lakshmi Ammavari Catering Services’ actual customers or finances.</span>
      </div>
      <div className="dashboard-toolbar">
        <Select id="dashboard-month" labelText="Reporting month" defaultValue={monthValue}>
          <SelectItem value={monthValue} text={currentMonth} />
          <SelectItem value="2026-11" text="November 2026 (demo)" />
          <SelectItem value="2026-10" text="October 2026 (demo)" />
        </Select>
        <p className="dashboard-toolbar__timezone">Business timezone: Asia/Kolkata</p>
      </div>

      <section className="summary-grid" aria-label="Demonstration summary">
        {summaryRows.map((item) => <SummaryTile key={item.label} label={item.label} detail={item.detail}>
          {item.label.includes("events") ? item.value : <FinancialAmount value={item.value} />}
        </SummaryTile>)}
      </section>

      <section className="dashboard-section" aria-labelledby="today-events-title">
        <div className="dashboard-section__heading"><h2 id="today-events-title">Today’s catering events</h2><Tag type="cool-gray">Demo schedule</Tag></div>
        <ResponsiveDataTable
          label="Today's demonstration catering events"
          headers={["Event", "Time (IST)", "Venue", "Status"]}
          rows={demoEvents.map((event) => ({ id: event.id, cells: [event.event, event.when, event.venue, <StatusTag key={`${event.id}-status`} label={event.status} type={event.status === "In progress" ? "blue" : "cool-gray"} />] }))}
        />
      </section>

      <div className="dashboard-two-column">
        <section className="dashboard-section" aria-labelledby="upcoming-events-title">
          <div className="dashboard-section__heading"><h2 id="upcoming-events-title">Upcoming events</h2></div>
          <ResponsiveDataTable label="Upcoming demonstration events" headers={["Event", "Date", "Sessions"]} rows={demoUpcoming.map((event) => ({ id: event.id, cells: [event.event, formatDate(event.date), event.count] }))} />
        </section>
        <section className="dashboard-section" aria-labelledby="pending-payments-title">
          <div className="dashboard-section__heading"><h2 id="pending-payments-title">Pending customer payments</h2></div>
          <ResponsiveDataTable label="Pending demonstration payments" headers={["Customer", "Event", "Amount due"]} rows={demoPayments.map((payment) => ({ id: payment.id, cells: [payment.customer, payment.event, <FinancialAmount key={`${payment.id}-amount`} value={payment.amount} />] }))} />
        </section>
        <section className="dashboard-section" aria-labelledby="recent-expenses-title">
          <div className="dashboard-section__heading"><h2 id="recent-expenses-title">Recent expenses</h2></div>
          <ResponsiveDataTable label="Recent demonstration expenses" headers={["Payee", "Date", "Amount"]} rows={demoExpenses.map((expense) => ({ id: expense.id, cells: [expense.shop, formatDate(expense.date), <FinancialAmount key={`${expense.id}-amount`} value={expense.amount} />] }))} />
        </section>
        <section className="dashboard-section" aria-labelledby="pending-completion-title">
          <div className="dashboard-section__heading"><h2 id="pending-completion-title">Pending session completion</h2></div>
          <div className="completion-queue"><p>One synthetic meal session needs a completion review.</p><StatusTag label="Review manually" type="warm-gray" /></div>
        </section>
      </div>
      <p className="dashboard-demo-note">Phase 1 preview only. No totals are computed or posted by this dashboard.</p>
    </div>
  </PageContainer>;
}
