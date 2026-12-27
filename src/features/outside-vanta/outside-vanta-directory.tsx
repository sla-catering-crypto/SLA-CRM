"use client";

import Link from "next/link";
import * as React from "react";
import { Select, SelectItem, TextInput } from "@carbon/react";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { StatusTag } from "@/components/page-layout";
import { formatDate, formatINR } from "@/lib/format/india";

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

export function OutsideVantaDirectory({ events }: { events: OutsideVantaEventRow[] }) {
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
      <div key={`${event.id}-actions`} className="outside-vanta-directory__actions"><Link href={`/outside-vanta/${event.id}`}>View</Link><Link href={`/outside-vanta/${event.id}/edit`}>Edit</Link></div>,
    ],
  }));
  return <section className="outside-vanta-directory" aria-label="Outside Vanta events">
    <div className="outside-vanta-directory__filters">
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
    </div>
    <ResponsiveDataTable label="Outside Vanta events" headers={["Event ID", "Customer", "Mobile", "Event date", "Location", "Staff count", "Customer charge", "Staff cost", "Customer outstanding", "Event status", "Actions"]} rows={rows} searchable pageSize={10} priorityColumns={[0, 1, 3]} monetaryColumns={[6, 7, 8]} />
  </section>;
}
