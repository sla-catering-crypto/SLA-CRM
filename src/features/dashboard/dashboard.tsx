"use client";

import { useState } from "react";
import { InlineNotification, Select, SelectItem } from "@carbon/react";
import { Calendar, ChartLine, Currency, Money, Purchase, Wallet } from "@carbon/icons-react";
import { NewBookingAction } from "@/features/bookings/new-booking-action";
import { FinancialAmount } from "@/components/financial-amount";
import { PageContainer, PageHeader, StatusTag, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import { demoEvents, demoExpenses, demoPayments, demoSummary, demoUpcoming } from "./demo-data";
import { formatDate } from "@/lib/format/india";

const currentMonth = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date());
const summaryIcons = [ChartLine, Wallet, Currency, Purchase, Calendar, Money] as const;

export function Dashboard() {
  const [eventStatus, setEventStatus] = useState("all");
  const visibleEvents = demoEvents.filter((event) => eventStatus === "all" || event.status === eventStatus);

  return <PageContainer className="dashboard-page">
    <div className="dashboard-page__column">
      <div className="dashboard-intro">
        <PageHeader
          title="Dashboard"
          current="Dashboard"
          description="Catering work, collections and costs at a glance."
          actions={<NewBookingAction />}
        />
        <InlineNotification
          className="dashboard-demo-notice"
          kind="info"
          lowContrast
          hideCloseButton
          title="Demonstration data"
          subtitle="All figures and records on this screen are synthetic demonstration data. No business records are connected."
        />
        <div className="dashboard-toolbar">
          <Select id="dashboard-month" labelText="Reporting month" defaultValue="current">
            <SelectItem value="current" text={currentMonth} />
            <SelectItem value="2026-11" text="November 2026 (demo)" />
            <SelectItem value="2026-10" text="October 2026 (demo)" />
          </Select>
          <Select id="dashboard-event-status" labelText="Event status" value={eventStatus} onChange={(event) => setEventStatus(event.currentTarget.value)}>
            <SelectItem value="all" text="All events" />
            <SelectItem value="Scheduled" text="Scheduled" />
            <SelectItem value="In progress" text="In progress" />
          </Select>
        </div>
      </div>

      <section className="summary-grid" aria-label="Demonstration financial summary">
        {demoSummary.map((item, index) => {
          const Icon = summaryIcons[index];
          return <SummaryTile key={item.label} label={item.label} detail={item.detail} icon={<Icon size={20} />}>
            {item.label.includes("events") ? item.value : <FinancialAmount value={item.value} />}
          </SummaryTile>;
        })}
      </section>

      <section className="dashboard-section" aria-labelledby="today-events-title">
        <div className="dashboard-section__heading"><h2 id="today-events-title">Today’s catering events</h2></div>
        <ResponsiveDataTable
          label="Today's demonstration catering events"
          headers={["Event", "Time (IST)", "Venue", "Status"]}
          rows={visibleEvents.map((event) => ({ id: event.id, searchText: `${event.event} ${event.when} ${event.venue} ${event.status}`, cells: [event.event, event.when, event.venue, <StatusTag key={`${event.id}-status`} label={event.status} type={event.status === "In progress" ? "blue" : "cool-gray"} />] }))}
          priorityColumns={[0, 1]}
          searchable
          pageSize={3}
        />
        <div className="completion-queue"><p><strong>Pending completion:</strong> One meal session needs review.</p><StatusTag label="Review manually" type="warm-gray" /></div>
      </section>

      <section className="dashboard-section" aria-labelledby="upcoming-events-title">
        <div className="dashboard-section__heading"><h2 id="upcoming-events-title">Upcoming events</h2></div>
        <ResponsiveDataTable label="Upcoming demonstration events" headers={["Event", "Date", "Sessions"]} rows={demoUpcoming.map((event) => ({ id: event.id, cells: [event.event, formatDate(event.date), event.count] }))} priorityColumns={[0, 1]} />
      </section>

      <section className="dashboard-section" aria-labelledby="pending-payments-title">
        <div className="dashboard-section__heading"><h2 id="pending-payments-title">Pending customer payments</h2></div>
        <ResponsiveDataTable label="Pending demonstration payments" headers={["Customer", "Event", "Amount due"]} rows={demoPayments.map((payment) => ({ id: payment.id, cells: [payment.customer, payment.event, <FinancialAmount key={`${payment.id}-amount`} value={payment.amount} />] }))} monetaryColumns={[2]} priorityColumns={[0, 2]} />
      </section>

      <section className="dashboard-section" aria-labelledby="recent-expenses-title">
        <div className="dashboard-section__heading"><h2 id="recent-expenses-title">Recent expenses</h2></div>
        <ResponsiveDataTable label="Recent demonstration expenses" headers={["Payee", "Date", "Amount"]} rows={demoExpenses.map((expense) => ({ id: expense.id, cells: [expense.shop, formatDate(expense.date), <FinancialAmount key={`${expense.id}-amount`} value={expense.amount} />] }))} monetaryColumns={[2]} priorityColumns={[0, 2]} />
      </section>
    </div>
  </PageContainer>;
}
