"use client";

import Link from "next/link";
import * as React from "react";
import { Button, Select, SelectItem, TextInput } from "@carbon/react";
import { FilterPanel } from "@/components/filter-panel";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { StatusTag } from "@/components/page-layout";
import { formatDate, formatINR } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export type OutsideVantaEventRow = {
  id: string;
  bookingCode: string;
  customerName: string;
  mobile: string;
  eventDate: string;
  location: string;
  staffCount: number;
  customerCharge: string | null;
  staffCost: string | null;
  customerOutstanding: string | null;
  bookingStatus: string;
  paymentStatus: "unpaid" | "partial" | "paid" | "unavailable";
};

export function OutsideVantaDirectory({ events, userEmail }: { events: OutsideVantaEventRow[]; userEmail?: string }) {
  const [range, setRange] = React.useState({ from: "", to: "" });
  const [status, setStatus] = React.useState("all");
  const [payment, setPayment] = React.useState("all");
  const [sort, setSort] = React.useState("date_asc");
  const filtered = events.filter((event) => {
    if (status !== "all" && event.bookingStatus !== status) return false;
    if (payment !== "all" && event.paymentStatus !== payment) return false;
    if (range.from && event.eventDate < range.from) return false;
    if (range.to && event.eventDate > range.to) return false;
    return true;
  }).sort((left, right) => {
    if (sort === "customer") return left.customerName.localeCompare(right.customerName, "en-IN");
    const comparison = left.eventDate.localeCompare(right.eventDate);
    return sort === "date_desc" ? -comparison : comparison;
  });
  const rows: ResponsiveTableRow[] = filtered.map((event) => ({
    id: event.id,
    searchText: `${event.bookingCode} ${event.customerName} ${event.mobile} ${event.location} ${event.bookingStatus} ${event.paymentStatus}`,
    cells: [
      <Link key={`${event.id}-code`} href={`/outside-vanta/${event.id}`}>{event.bookingCode}</Link>,
      event.customerName,
      event.mobile,
      event.eventDate ? formatDate(event.eventDate) : "Date unavailable",
      event.location || "Location unavailable",
      String(event.staffCount),
      event.customerCharge === null ? "Unavailable" : formatINR(event.customerCharge),
      event.staffCost === null ? "Unavailable" : formatINR(event.staffCost),
      event.customerOutstanding === null ? "Unavailable" : formatINR(event.customerOutstanding),
      <StatusTag key={`${event.id}-status`} label={event.bookingStatus.replaceAll("_", " ")} type={event.bookingStatus === "completed" ? "green" : event.bookingStatus === "cancelled" ? "red" : event.bookingStatus === "draft" ? "warm-gray" : "blue"} />,
      <RecordActionsMenu key={`${event.id}-actions`} entityType="outside_vanta" entityId={event.id} label="Outside Vanta event" viewHref={`/outside-vanta/${event.id}`} editHref={event.bookingStatus === "draft" ? `/outside-vanta/${event.id}/edit` : undefined} archiveEligible={event.bookingStatus === "completed" || event.bookingStatus === "cancelled"} userEmail={userEmail} />,
    ],
  }));
  return <section className="outside-vanta-directory" aria-label="Outside Vanta events">
    <FilterPanel><div className="outside-vanta-directory__filters">
      <TextInput id="outside-date-from" type="date" labelText="From date" value={range.from} onChange={(event) => setRange({ ...range, from: event.currentTarget.value })} />
      <TextInput id="outside-date-to" type="date" labelText="To date" value={range.to} onChange={(event) => setRange({ ...range, to: event.currentTarget.value })} />
      <Select id="outside-status-filter" labelText="Event status" value={status} onChange={(event) => setStatus(event.currentTarget.value)}>
        <SelectItem value="all" text="All statuses" /><SelectItem value="draft" text="Draft" /><SelectItem value="confirmed" text="Confirmed" /><SelectItem value="in_progress" text="In progress" /><SelectItem value="completed" text="Completed" /><SelectItem value="cancelled" text="Cancelled" />
      </Select>
      <Select id="outside-payment-filter" labelText="Payment status" value={payment} onChange={(event) => setPayment(event.currentTarget.value)}>
        <SelectItem value="all" text="All payment statuses" /><SelectItem value="unpaid" text="Unpaid" /><SelectItem value="partial" text="Partial" /><SelectItem value="paid" text="Paid" /><SelectItem value="unavailable" text="Unavailable" />
      </Select>
      <Select id="outside-sort" labelText="Sort by" value={sort} onChange={(event) => setSort(event.currentTarget.value)}>
        <SelectItem value="date_asc" text="Event date: earliest" /><SelectItem value="date_desc" text="Event date: latest" /><SelectItem value="customer" text="Customer name" />
      </Select>
      <Button type="button" kind="tertiary" onClick={() => { setRange({ from: "", to: "" }); setStatus("all"); setPayment("all"); setSort("date_asc"); }}>Reset filters</Button>
    </div></FilterPanel>
    <ResponsiveDataTable label="Outside Vanta events" headers={["Event ID", "Customer", "Mobile", "Event date", "Location", "Staff count", "Customer charge", "Staff cost", "Customer outstanding", "Event status", "Actions"]} rows={rows} searchable pageSize={10} priorityColumns={[0, 1, 3, 10]} monetaryColumns={[6, 7, 8]} recordType="outside_vanta" bulkActions={["archive", "remove"]} userEmail={userEmail} />
  </section>;
}
