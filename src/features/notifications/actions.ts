"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/owner";

export async function markNotificationAction(formData: FormData) {
  const { supabase } = await requireOwner();
  const id = String(formData.get("id") ?? "");
  const action = String(formData.get("action") ?? "read");
  if (!id || !["read", "dismiss"].includes(action)) return;
  await supabase.rpc("mark_notification", { p_id: id, p_action: action });
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

export async function markAllNotificationsReadAction() {
  const { supabase } = await requireOwner();
  await supabase.rpc("mark_all_notifications_read");
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

export async function saveNotificationPreferencesAction(_previous: { ok: boolean; message: string }, formData: FormData) {
  const { supabase } = await requireOwner();
  const completion = String(formData.get("completion_delay_minutes") ?? "");
  const preparation = String(formData.get("preparation_time") ?? "");
  const result = await supabase.rpc("notification_preferences_save", { p_preferences: {
    event_reminders: formData.get("event_reminders") === "on",
    finance_reminders: formData.get("finance_reminders") === "on",
    budget_alerts: formData.get("budget_alerts") === "on",
    monthly_summary: formData.get("monthly_summary") === "on",
    reminder_three_days: formData.get("reminder_three_days") === "on",
    reminder_one_day: formData.get("reminder_one_day") === "on",
    reminder_event_day: formData.get("reminder_event_day") === "on",
    preparation_time: preparation || null,
    completion_delay_minutes: completion ? Number(completion) : null,
  } });
  revalidatePath("/settings/notifications");
  return { ok: !result.error, message: result.error ? "Preferences could not be saved. Check that Phase 8 migration 017 is installed." : "Notification preferences saved." };
}

export async function registerPushSubscriptionAction(subscription: PushSubscriptionJSON, userAgent: string) {
  const { supabase } = await requireOwner();
  const result = await supabase.rpc("register_push_subscription", { p_subscription: subscription, p_user_agent: userAgent.slice(0, 500) });
  if (result.error) return { ok: false, message: "This device could not be registered. Sign out from any previous SLA CRM account on this browser, then try again." };
  revalidatePath("/settings/devices");
  return { ok: true, message: "This device is registered for push notifications." };
}

export async function deactivatePushDeviceAction(formData: FormData) {
  const { supabase } = await requireOwner();
  const id = String(formData.get("id") ?? "");
  if (id) await supabase.rpc("deactivate_push_subscription", { p_subscription_id: id });
  revalidatePath("/settings/devices");
}

export async function disablePushOnLogoutAction(endpoint: string) {
  try {
    const { supabase } = await requireOwner({ mfa: false });
    await supabase.rpc("deactivate_push_subscription_by_endpoint", { p_endpoint: endpoint });
  } catch { /* Logging out must remain possible if the Phase 8 migration is unavailable. */ }
}

export async function queueTestPushAction() {
  const { supabase } = await requireOwner();
  const result = await supabase.rpc("queue_test_push");
  revalidatePath("/settings/devices");
  return result.error ? { ok: false, message: "Subscribe this device and verify the notification worker before sending a test." } : { ok: true, message: "Test notification queued. Delivery depends on the hosted worker and VAPID setup." };
}
