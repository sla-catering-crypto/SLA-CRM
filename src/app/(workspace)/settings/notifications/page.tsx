import { InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { NotificationPreferencesForm } from "@/features/notifications/preferences-form";
import { requireOwner } from "@/lib/auth/owner";

export default async function NotificationSettingsPage() {
  const { supabase, user } = await requireOwner();
  const { data, error } = await supabase.from("notification_preferences").select("event_reminders,finance_reminders,budget_alerts,monthly_summary,reminder_three_days,reminder_one_day,reminder_event_day,preparation_time,completion_delay_minutes").eq("user_id", user.id).maybeSingle();
  return <PageContainer><ContentColumn>
    <PageHeader title="Notification preferences" current="Notification settings" description="Choose which in-app reminders the owner receives and when event reviews are scheduled." />
    {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Phase 8 settings are not available yet" subtitle="Install and verify migration 017 before saving notification preferences." /> : <NotificationPreferencesForm initial={data ?? {}} />}
    <p>Financial reminders are off by default. No repeated overdue cadence is enabled. Browser push must be opted into separately for each device.</p>
  </ContentColumn></PageContainer>;
}
