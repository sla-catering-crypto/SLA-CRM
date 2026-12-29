"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, InlineNotification, Select, SelectItem, Tag } from "@carbon/react";
import { ArrowLeft, ArrowRight, Calendar as CalendarIcon, CheckmarkFilled, CloseFilled, WarningFilled } from "@carbon/icons-react";
import { calendarEventsForDate, calendarMonthCells, calendarRange, findCalendarConflicts, formatBusinessDate, formatBusinessTime, indiaDateKey, parseBusinessDate, shiftBusinessDate, type CalendarEvent } from "./model";
import { WhatsAppComposer } from "@/features/whatsapp/whatsapp-composer";

type View = "month" | "week" | "day" | "agenda";
type Filter = "all" | "regular" | "outside_vanta" | "confirmed" | "in_progress" | "completed" | "cancelled" | "pending_completion";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function locationHref(value: string, venue: string) {
  try { const url = new URL(value); if (url.protocol === "https:" || url.protocol === "http:") return url.href; } catch { /* Fall back to the venue search below. */ }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue)}`;
}

function eventState(event: CalendarEvent, conflicting = false) {
  if (event.bookingStatus === "cancelled" || event.sessionStatus === "cancelled") return { label: "Cancelled", className: "cancelled", icon: CloseFilled };
  if (conflicting) return { label: "Schedule conflict", className: "conflict", icon: WarningFilled };
  if (event.sessionStatus === "completed" || event.bookingStatus === "completed") return { label: "Completed", className: "completed", icon: CheckmarkFilled };
  if (event.bookingStatus === "in_progress") return { label: "In progress", className: "in-progress", icon: WarningFilled };
  if (event.bookingStatus === "confirmed") return { label: "Pending completion", className: "pending", icon: WarningFilled };
  return { label: "Draft", className: "draft", icon: CalendarIcon };
}

function EventCard({ event, onOpen, compact = false, conflicting = false }: { event: CalendarEvent; onOpen: () => void; compact?: boolean; conflicting?: boolean }) {
  const state = eventState(event, conflicting);
  const Icon = state.icon;
  return <button type="button" className={`calendar-event calendar-event--${event.bookingType} calendar-event--${state.className}`} onClick={onOpen} aria-label={`${event.customerName}, ${event.bookingCode}, ${event.sessionName}, ${state.label}`}>
    <span className="calendar-event__line"><Icon size={16} aria-hidden="true" /><strong>{event.customerName}</strong></span>
    <span className="calendar-event__line calendar-event__meta">{event.bookingCode} · {event.sessionName}</span>
    {!compact ? <><span className="calendar-event__line calendar-event__meta">{event.functionType} · {event.mealType.replaceAll("_", " ")}</span><span className="calendar-event__line calendar-event__meta">{formatBusinessTime(event.startsAt)}–{formatBusinessTime(event.endsAt)} · {event.billablePlates.toLocaleString("en-IN")} plates</span><span className="calendar-event__line calendar-event__meta">{event.venue}</span></> : null}
    <span className="calendar-event__labels"><span>{event.bookingType === "outside_vanta" ? "Outside Vanta" : "Regular"}</span><span>{state.label}</span></span>
  </button>;
}

export function CalendarWorkspace({ events, initialDate, initialView, loadError }: { events: CalendarEvent[]; initialDate: string; initialView: View; loadError: boolean }) {
  const router = useRouter();
  const [date, setDate] = useState(initialDate);
  const [view, setView] = useState<View>(initialView);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<CalendarEvent | null>(null);
  const conflicts = useMemo(() => findCalendarConflicts(events), [events]);
  const conflictingIds = useMemo(() => new Set(conflicts.filter((conflict) => conflict.kind !== "multiple_events").flatMap((conflict) => conflict.eventIds)), [conflicts]);
  const visible = useMemo(() => events.filter((event) => {
    if (filter === "all") return true;
    if (filter === "regular" || filter === "outside_vanta") return event.bookingType === filter;
    if (filter === "pending_completion") return event.bookingStatus === "confirmed" && event.sessionStatus === "scheduled";
    if (filter === "completed") return event.sessionStatus === "completed" || event.bookingStatus === "completed";
    if (filter === "cancelled") return event.bookingStatus === "cancelled" || event.sessionStatus === "cancelled";
    return event.bookingStatus === filter;
  }), [events, filter]);
  const range = calendarRange(date, view);
  const dayEvents = calendarEventsForDate(visible, date);
  const workerDays = new Set(dayEvents.flatMap((event) => event.staff.map((staff) => `${staff.id}:${staff.workDate}`))).size;
  const dayPlates = dayEvents.reduce((sum, event) => sum + event.expectedPlates, 0);
  const dateConflicts = conflicts.filter((conflict) => conflict.date >= range.start && conflict.date < range.end);

  function navigate(nextDate: string, nextView = view) {
    setDate(nextDate);
    setView(nextView);
    setSelected(null);
    router.push(`/calendar?date=${nextDate}&view=${nextView}`);
  }

  function step(direction: number) {
    if (view === "month") {
      const current = parseBusinessDate(date);
      current.setUTCMonth(current.getUTCMonth() + direction, 1);
      navigate(`${current.getUTCFullYear()}-${String(current.getUTCMonth() + 1).padStart(2, "0")}-01`);
    } else navigate(shiftBusinessDate(date, view === "week" ? direction * 7 : direction));
  }

  const monthCells = calendarMonthCells(date);
  const sessionsForDate = (key: string) => calendarEventsForDate(visible, key);
  const title = view === "month"
    ? formatBusinessDate(`${date.slice(0, 7)}-01`, { month: "long", year: "numeric" })
    : view === "week" ? `${formatBusinessDate(range.start, { day: "numeric", month: "short" })} – ${formatBusinessDate(shiftBusinessDate(range.end, -1), { day: "numeric", month: "short", year: "numeric" })}`
      : formatBusinessDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return <div className="calendar-workspace">
    <div className="calendar-toolbar">
      <div className="calendar-toolbar__navigation">
        <Button kind="tertiary" size="sm" onClick={() => navigate(indiaDateKey(new Date()))}>Today</Button>
        <Button kind="ghost" size="sm" hasIconOnly renderIcon={ArrowLeft} iconDescription="Previous period" onClick={() => step(-1)} />
        <Button kind="ghost" size="sm" hasIconOnly renderIcon={ArrowRight} iconDescription="Next period" onClick={() => step(1)} />
        <h2 aria-live="polite">{title}</h2>
      </div>
      <div className="calendar-toolbar__filters">
        <label className="calendar-date-select" htmlFor="calendar-date">Go to date<input id="calendar-date" type="date" value={date} onChange={(event) => { if (event.currentTarget.value) navigate(event.currentTarget.value); }} /></label>
        <Select id="calendar-view" labelText="View" value={view} onChange={(event) => navigate(date, event.currentTarget.value as View)}>
          <SelectItem value="month" text="Month" /><SelectItem value="week" text="Week" /><SelectItem value="day" text="Day" /><SelectItem value="agenda" text="Agenda" />
        </Select>
        <Select id="calendar-filter" labelText="Events" value={filter} onChange={(event) => setFilter(event.currentTarget.value as Filter)}>
          <SelectItem value="all" text="All events" /><SelectItem value="regular" text="Regular catering" /><SelectItem value="outside_vanta" text="Outside Vanta" />
          <SelectItem value="confirmed" text="Confirmed" /><SelectItem value="in_progress" text="In progress" /><SelectItem value="completed" text="Completed" />
          <SelectItem value="cancelled" text="Cancelled" /><SelectItem value="pending_completion" text="Pending completion" />
        </Select>
      </div>
    </div>
    {dateConflicts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title={`${dateConflicts.length} scheduling notice${dateConflicts.length === 1 ? "" : "s"}`} subtitle={dateConflicts.slice(0, 3).map((item) => item.message).join(" ")} /> : null}
    <section className="calendar-summary" aria-label={`Daily operations for ${formatBusinessDate(date)}`}>
      <div><strong>{new Set(dayEvents.map((event) => event.bookingId)).size}</strong><span>Bookings on selected day</span></div>
      <div><strong>{dayEvents.length}</strong><span>Scheduled meal sessions</span></div>
      <div><strong>{dayPlates.toLocaleString("en-IN")}</strong><span>Expected plates</span></div>
      <div><strong>{workerDays}</strong><span>Assigned worker-days</span></div>
      <div><strong>{dayEvents.filter((event) => event.bookingStatus === "confirmed" && event.sessionStatus === "scheduled").length}</strong><span>Pending completion</span></div>
    </section>
    {view === "month" ? <div className="calendar-month" role="grid" aria-label="Monthly meal-session calendar">
      <div className="calendar-month__weekdays" role="row">{weekdays.map((day) => <span role="columnheader" key={day}>{day}</span>)}</div>
      <div className="calendar-month__cells">{monthCells.map((key) => {
        const rows = sessionsForDate(key);
        const inMonth = key.slice(0, 7) === date.slice(0, 7);
        return <section key={key} className={`calendar-day${inMonth ? "" : " calendar-day--outside"}`} role="gridcell" aria-label={`${formatBusinessDate(key)}: ${rows.length} sessions`}>
          <button type="button" className={`calendar-day__number${key === indiaDateKey(new Date()) ? " calendar-day__number--today" : ""}`} onClick={() => navigate(key, "day")}>{Number(key.slice(-2))}</button>
          <div className="calendar-day__events">{rows.slice(0, 3).map((event) => <EventCard key={event.id} event={event} compact conflicting={conflictingIds.has(event.id)} onOpen={() => setSelected(event)} />)}{rows.length > 3 ? <button type="button" className="calendar-more" onClick={() => navigate(key, "day")}>+{rows.length - 3} more sessions</button> : null}</div>
        </section>;
      })}</div>
    </div> : null}
    {view === "week" ? <div className="calendar-week">{Array.from({ length: 7 }, (_, index) => shiftBusinessDate(range.start, index)).map((key) => <section key={key} className="calendar-week__day"><button type="button" className="calendar-week__date" onClick={() => navigate(key, "day")}>{formatBusinessDate(key, { weekday: "short", day: "numeric", month: "short" })}</button>{sessionsForDate(key).map((event) => <EventCard key={event.id} event={event} conflicting={conflictingIds.has(event.id)} onOpen={() => setSelected(event)} />)}</section>)}</div> : null}
    {view === "day" ? <div className="calendar-agenda">{dayEvents.length ? dayEvents.map((event) => <EventCard key={event.id} event={event} conflicting={conflictingIds.has(event.id)} onOpen={() => setSelected(event)} />) : <div className="empty-state"><h3>No meal sessions</h3><p>There are no authorized booking sessions scheduled for this day.</p></div>}</div> : null}
    {view === "agenda" ? <div className="calendar-agenda">{visible.map((event) => <div className="calendar-agenda__row" key={event.id}><time>{formatBusinessDate(indiaDateKey(event.startsAt))}<br />{formatBusinessTime(event.startsAt)}</time><EventCard event={event} conflicting={conflictingIds.has(event.id)} onOpen={() => setSelected(event)} /></div>)}{!visible.length ? <div className="empty-state"><h3>No meal sessions in this period</h3><p>Change the date or event filter to see another schedule.</p></div> : null}</div> : null}
    {selected ? <aside className="calendar-detail" aria-labelledby="calendar-detail-title"><div className="calendar-detail__header"><div><p className="eyebrow">{selected.bookingCode} · {selected.sessionCode}</p><h2 id="calendar-detail-title">{selected.customerName}</h2></div><Button kind="ghost" size="sm" hasIconOnly renderIcon={CloseFilled} iconDescription="Close event details" onClick={() => setSelected(null)} /></div>
      <p><strong>{selected.functionType}</strong> · {selected.sessionName} ({selected.mealType.replaceAll("_", " ")})</p><p>{formatBusinessDate(indiaDateKey(selected.startsAt))} · {formatBusinessTime(selected.startsAt)}–{formatBusinessTime(selected.endsAt)}</p><p>{selected.venue}</p><p>{selected.billablePlates.toLocaleString("en-IN")} billable plates · {selected.expectedPlates.toLocaleString("en-IN")} expected plates</p>
      <Tag type={selected.bookingType === "outside_vanta" ? "purple" : "blue"}>{selected.bookingType === "outside_vanta" ? "Outside Vanta" : "Regular catering"}</Tag> <Tag type={eventState(selected).className === "completed" ? "green" : eventState(selected).className === "cancelled" ? "cool-gray" : "warm-gray"}>{eventState(selected).label}</Tag>
      <div className="calendar-detail__actions">
        <Link href={`${selected.bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${selected.bookingId}`}>View booking</Link>
        <Link href={`${selected.bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${selected.bookingId}/edit`}>Edit booking</Link>
        <Link href={`${selected.bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${selected.bookingId}#sessions`}>View menu</Link>
        {selected.staff.length ? <Link href={`${selected.bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${selected.bookingId}#staff`}>View staff assignments</Link> : null}
        <a href={`tel:+91${selected.customerMobile.replace(/\D/g, "").replace(/^91/, "")}`}>Call customer</a>
        <WhatsAppComposer phone={selected.customerMobile} values={{ customerName: selected.customerName, bookingCode: selected.bookingCode, eventDate: formatBusinessDate(indiaDateKey(selected.startsAt)), venue: selected.venue }} />
        <a href={locationHref(selected.locationUrl, selected.venue)} target="_blank" rel="noreferrer">Open location</a>
        <Link href={`/bookings/${selected.bookingId}#payments`}>Record payment</Link>
        <Link href={`${selected.bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${selected.bookingId}#session-${selected.id}`}>Complete session</Link>
      </div>
    </aside> : null}
    {loadError ? <p className="calendar-workspace__note" role="status">The page currently shows no synthetic events. Hosted data will appear after the owner query succeeds.</p> : null}
  </div>;
}
