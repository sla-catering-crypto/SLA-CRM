import { PageContainer, PageHeader } from "@/components/page-layout";
import { ActivityLogExplorer, type ActivityLogRow } from "@/features/users/activity-log-explorer";
import { requireOwner } from "@/lib/auth/owner";
import { getManagedProfiles } from "@/features/users/queries";

function sanitize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.slice(0, 30).map(sanitize).join(", ")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 40).map(([key, item]) => {
      const protectedKey = /(password|token|secret|private.?key|account.?number|routing|mfa)/i.test(key);
      return `${key}: ${protectedKey ? "[redacted]" : sanitize(item)}`;
    });
    return `{${entries.join("; ")}}`.slice(0, 800);
  }
  if (typeof value === "string") return value.replace(/\b(?:sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]{30,})\b/g, "[redacted]").slice(0, 400);
  return String(value ?? "");
}

export default async function ActivityLogsPage() {
  const { supabase } = await requireOwner();
  const [{ data, error }, profiles] = await Promise.all([
    supabase.from("audit_logs").select("id,occurred_at,actor_id,action,entity_type,entity_id,details").order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(500),
    getManagedProfiles(),
  ]);
  if (error) throw new Error("Activity log is unavailable. Review the Phase 9 audit read policy.");
  const profileNames = new Map(profiles.map((profile) => [profile.id, `${profile.display_name} (${profile.email})`]));
  const entries: ActivityLogRow[] = (data ?? []).map((row) => ({
    id: String(row.id), occurredAt: row.occurred_at, actor: row.actor_id ? profileNames.get(row.actor_id) ?? "Former profile" : "System",
    target: [row.entity_type, row.entity_id].filter(Boolean).join(" · "), action: row.action,
    module: row.entity_type, details: sanitize(row.details),
  }));
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="Activity logs" current="Activity logs" description="Append-only records of account, permission and application changes. Details are redacted before rendering." />
    <ActivityLogExplorer entries={entries} />
  </div></PageContainer>;
}
