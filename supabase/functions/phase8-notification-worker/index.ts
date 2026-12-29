import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@4.0.0";

const response = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

function constantTimeEqual(left: string, right: string) {
  let mismatch = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) mismatch |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  return mismatch === 0;
}

function publicError(error: unknown) {
  const value = error instanceof Error ? error.message : "Delivery failed";
  if (/\b(404|410)\b/.test(value)) return "subscription expired";
  if (/\b(429|5\d\d)\b/.test(value)) return "push provider temporarily unavailable";
  return "push delivery failed";
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return response(405, { error: "POST required" });
  const workerToken = Deno.env.get("SLA_NOTIFICATION_WORKER_TOKEN") ?? "";
  const suppliedToken = request.headers.get("x-worker-token") ?? "";
  if (workerToken.length < 32 || !constantTimeEqual(workerToken, suppliedToken)) return response(401, { error: "Unauthorized" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return response(503, { error: "Worker configuration is incomplete" });
  const client = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const vapidPublic = Deno.env.get("NEXT_PUBLIC_VAPID_PUBLIC_KEY") ?? "";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "";
  const pushReady = Boolean(vapidPublic && vapidPrivate && vapidSubject);
  if (pushReady) webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const cleaned = await client.rpc("cleanup_phase8_stale_jobs");
  if (cleaned.error) return response(500, { error: "Could not clean stale notification jobs" });
  const scheduled = await client.rpc("schedule_phase8_notifications");
  if (scheduled.error) return response(500, { error: "Could not schedule notifications" });
  const alerts = await client.rpc("process_budget_alerts");
  if (alerts.error) return response(500, { error: "Could not process budget alerts" });
  const claimed = await client.rpc("claim_notification_jobs", { p_limit: 40 });
  if (claimed.error) return response(500, { error: "Could not claim notification jobs" });

  let delivered = 0;
  let retried = 0;
  let skipped = 0;
  for (const job of claimed.data ?? []) {
    try {
      const current = await client.rpc("notification_job_is_current", { p_job_id: job.id });
      if (current.error) throw new Error("schedule validation failed");
      if (!current.data) {
        await client.from("notification_jobs").update({ status: "cancelled", locked_at: null, updated_at: new Date().toISOString() }).eq("id", job.id);
        skipped += 1;
        continue;
      }

      const payload = (job.payload ?? {}) as Record<string, unknown>;
      let notificationId = typeof payload.notification_id === "string" ? payload.notification_id : null;
      if (!notificationId) {
        const notification = {
          user_id: job.user_id,
          notification_type: job.job_type,
          title: typeof payload.title === "string" ? payload.title : "SLA CRM update",
          message: typeof payload.message === "string" ? payload.message : "Sign in to review an update.",
          related_entity_type: job.related_entity_type,
          related_entity_id: job.related_entity_id,
          priority: "normal",
          scheduled_at: job.scheduled_at,
          dedupe_key: job.dedupe_key,
        };
        await client.from("notifications").upsert(notification, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true });
        const lookup = await client.from("notifications").select("id").eq("user_id", job.user_id).eq("dedupe_key", job.dedupe_key).maybeSingle();
        if (lookup.error || !lookup.data) throw new Error("in-app delivery was not stored");
        notificationId = lookup.data.id;
      }

      const inAppDelivery = await client.from("notification_deliveries").select("id").eq("notification_id", notificationId).eq("channel", "in_app").is("push_subscription_id", null).limit(1).maybeSingle();
      if (!inAppDelivery.data) await client.from("notification_deliveries").insert({ notification_id: notificationId, channel: "in_app", status: "sent", attempt_count: job.attempt_count, delivered_at: new Date().toISOString() });
      const subscriptions = await client.from("push_subscriptions").select("id,endpoint,p256dh,auth_secret,failure_count").eq("user_id", job.user_id).eq("active", true);
      if (subscriptions.error) throw new Error("device lookup failed");
      let transientFailure = false;
      for (const subscription of subscriptions.data ?? []) {
        if (!pushReady) {
          await client.from("notification_deliveries").upsert({ notification_id: notificationId, push_subscription_id: subscription.id, channel: "web_push", status: "skipped", attempt_count: job.attempt_count, last_error: "VAPID is not configured" }, { onConflict: "notification_id,channel,push_subscription_id" });
          continue;
        }
        try {
          await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret } }, JSON.stringify({
            title: "SLA CRM",
            body: "You have a catering business update. Sign in to review it.",
            tag: `sla-crm-${job.job_type}`,
          }), { TTL: 3600, urgency: "normal" });
          await client.from("push_subscriptions").update({ last_success_at: new Date().toISOString(), failure_count: 0 }).eq("id", subscription.id);
          await client.from("notification_deliveries").upsert({ notification_id: notificationId, push_subscription_id: subscription.id, channel: "web_push", status: "sent", attempt_count: job.attempt_count, delivered_at: new Date().toISOString(), last_error: null }, { onConflict: "notification_id,channel,push_subscription_id" });
        } catch (error) {
          const message = publicError(error);
          const expired = message === "subscription expired";
          await client.from("push_subscriptions").update({ active: !expired, last_failure_at: new Date().toISOString(), failure_count: subscription.failure_count + 1 }).eq("id", subscription.id);
          await client.from("notification_deliveries").upsert({ notification_id: notificationId, push_subscription_id: subscription.id, channel: "web_push", status: expired ? "expired" : "failed", attempt_count: job.attempt_count, last_error: message }, { onConflict: "notification_id,channel,push_subscription_id" });
          if (!expired) transientFailure = true;
        }
      }
      if (transientFailure) {
        await client.rpc("complete_notification_job", { p_job_id: job.id, p_error: "push delivery failed; retry scheduled" });
        retried += 1;
      } else {
        await client.rpc("complete_notification_job", { p_job_id: job.id, p_error: null });
        delivered += 1;
      }
    } catch {
      await client.rpc("complete_notification_job", { p_job_id: job.id, p_error: "worker processing failed" });
      retried += 1;
    }
  }
  return response(200, { claimed: claimed.data?.length ?? 0, delivered, retried, skipped, cleaned: cleaned.data ?? 0, scheduled: scheduled.data ?? 0, budgetAlerts: alerts.data ?? 0, webPushConfigured: pushReady });
});
