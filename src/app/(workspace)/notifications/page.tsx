import Link from "next/link";
import { Button, Tag } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatTime } from "@/lib/format/india";
import { markAllNotificationsReadAction, markNotificationAction } from "@/features/notifications/actions";

type Search = Promise<{ type?: string; view?: string; from?: string; to?: string; page?: string }>;
const types = ["event_reminder", "financial_reminder", "budget_alert", "monthly_summary", "system"];

function relatedHref(kind: string | null, id: string | null, notificationType: string) {
  if (notificationType === "monthly_summary") return "/finance/monthly-summary";
  if (notificationType === "budget_alert") return id ? `/budgets/${id}` : "/budgets";
  if (!kind || !id) return null;
  if (kind === "budget") return `/budgets/${id}`;
  if (kind === "expense") return `/finance/expenses/${id}`;
  if (kind === "booking" || kind === "booking_session") return "/calendar";
  return null;
}

export default async function NotificationsPage({ searchParams }: { searchParams: Search }) {
  const { supabase } = await requireOwner();
  const search = await searchParams;
  const page = Math.max(1, Number(search.page) || 1);
  let query = supabase.from("notifications").select("id,notification_type,title,message,related_entity_type,related_entity_id,priority,scheduled_at,read_at,created_at", { count: "exact" })
    .is("dismissed_at", null).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (types.includes(search.type ?? "")) query = query.eq("notification_type", search.type!);
  if (search.view === "unread") query = query.is("read_at", null);
  if (search.from) query = query.gte("created_at", `${search.from}T00:00:00+05:30`);
  if (search.to) query = query.lte("created_at", `${search.to}T23:59:59+05:30`);
  const { data, error, count } = await query.range((page - 1) * 25, page * 25 - 1);
  const rows = data ?? [];
  return <PageContainer><ContentColumn>
    <PageHeader title="Notifications" current="Notifications" description="Owner reminders and budget alerts. Opening or dismissing a notification never changes a financial record." actions={<form action={markAllNotificationsReadAction}><Button type="submit" kind="tertiary">Mark all as read</Button></form>} />
    {error ? <div className="notification-empty" role="status"><h2>Notifications are unavailable</h2><p>Install and verify Phase 8 migration 017 to open the notification centre.</p></div> : <>
      <nav className="notification-filters" aria-label="Notification filters">
        <Link href="/notifications">All</Link><Link href="/notifications?view=unread">Unread</Link>
        {types.map((type) => <Link key={type} href={`/notifications?type=${type}`}>{type.replaceAll("_", " ")}</Link>)}
      </nav>
      <form className="notification-date-filter" method="get"><label>From <input type="date" name="from" defaultValue={search.from} /></label><label>To <input type="date" name="to" defaultValue={search.to} /></label><Button type="submit" kind="tertiary" size="sm">Filter dates</Button></form>
      {!rows.length ? <div className="notification-empty"><h2>No notifications</h2><p>New event reminders and budget alerts appear here.</p></div> : <div className="notification-list">{rows.map((row) => {
        const href = relatedHref(row.related_entity_type, row.related_entity_id, row.notification_type);
        return <article key={row.id} className={`notification-card${row.read_at ? " notification-card--read" : ""}`}>
          <div className="notification-card__header"><div><h2>{row.title}</h2><p>{formatDate(row.created_at)} · {formatTime(row.created_at)}</p></div><Tag type={row.priority === "high" ? "red" : row.read_at ? "gray" : "blue"}>{row.read_at ? "Read" : row.priority === "high" ? "Priority" : "Unread"}</Tag></div>
          <p>{row.message}</p>
          <div className="notification-card__actions">{href ? <Link className="cds--btn cds--btn--tertiary cds--btn--sm" href={href}>Open related record</Link> : null}
            {!row.read_at ? <form action={markNotificationAction}><input type="hidden" name="id" value={row.id} /><input type="hidden" name="action" value="read" /><Button type="submit" size="sm" kind="ghost">Mark read</Button></form> : null}
            <form action={markNotificationAction}><input type="hidden" name="id" value={row.id} /><input type="hidden" name="action" value="dismiss" /><Button type="submit" size="sm" kind="ghost">Dismiss</Button></form>
          </div>
        </article>;
      })}</div>}
      <div className="notification-pagination"><span>{count ?? 0} notifications · page {page}</span>{page > 1 ? <Link href={`/notifications?page=${page - 1}`}>Previous page</Link> : null}{(count ?? 0) > page * 25 ? <Link href={`/notifications?page=${page + 1}`}>Next page</Link> : null}</div>
    </>}
    <p><Link href="/settings/notifications">Notification preferences</Link> · <Link href="/settings/devices">Manage devices</Link></p>
  </ContentColumn></PageContainer>;
}
