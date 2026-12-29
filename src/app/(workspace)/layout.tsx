import { AppShell } from "@/components/app-shell";
import { requireActiveProfile, requireOwner } from "@/lib/auth/owner";
import { recordServerPerformance, startServerTimer } from "@/lib/performance/supabase-fetch";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default async function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const startedAt = startServerTimer();
  const correlationId = (await headers()).get("x-sla-request-id") ?? undefined;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) redirect("/login");
  const { profile, supabase } = await requireActiveProfile();
  if (profile.role_code === "super_admin") await requireOwner();
  let unreadCount = 0;
  let notificationsPreview: Array<{ id: string; title: string; message: string; created_at: string; read_at: string | null }> = [];
  let permissions: string[] = [];
  try {
    const timed = async <T,>(name: string, task: () => PromiseLike<T>) => {
      const operationStartedAt = startServerTimer();
      const result = await task();
      recordServerPerformance(name, operationStartedAt, { supabase_requests: 1 }, correlationId);
      return result;
    };
    const [countResult, previewResult, permissionResult] = await Promise.all([
      timed("workspace.notification_count", () =>
      supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null).is("dismissed_at", null),
      ),
      timed("workspace.notification_preview", () =>
      supabase.from("notifications").select("id,title,message,created_at,read_at").is("dismissed_at", null).order("created_at", { ascending: false }).limit(5),
      ),
      timed("workspace.permissions", () =>
      supabase.rpc("get_my_effective_permissions"),
      ),
    ]);
    if (!countResult.error) unreadCount = countResult.count ?? 0;
    if (!previewResult.error) notificationsPreview = previewResult.data ?? [];
    if (!permissionResult.error) {
      permissions = ((permissionResult.data ?? []) as Array<{ permission_code: string; allowed: boolean }>).filter((item) => item.allowed).map((item) => item.permission_code);
    }
  } catch { /* P8 migration is not installed yet; the rest of the workspace remains usable. */ }
  recordServerPerformance("workspace.bootstrap", startedAt, { supabase_requests: 3 }, correlationId);
  return <AppShell identityKey={profile.id} displayName={profile.display_name} roleCode={profile.role_code} permissions={permissions} unreadCount={unreadCount} notificationsPreview={notificationsPreview}>{children}</AppShell>;
}
