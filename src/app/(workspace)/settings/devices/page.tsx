import { Button, InlineNotification } from "@carbon/react";
import { PageContainer, ContentColumn, PageHeader } from "@/components/page-layout";
import { DeviceControls } from "@/features/notifications/device-controls";
import { deactivatePushDeviceAction } from "@/features/notifications/actions";
import { requireOwner } from "@/lib/auth/owner";

export default async function DevicesSettingsPage() {
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.rpc("list_push_devices");
  return <PageContainer><ContentColumn>
    <PageHeader title="Notification devices" current="Devices" description="Manage this owner account’s registered browsers. Push previews use generic private text." />
    <DeviceControls publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} subscribed={Boolean(data?.some((device: { active: boolean }) => device.active))} />
    {error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Device list unavailable" subtitle="Install Phase 8 migration 017 and configure VAPID secrets before using Web Push." /> : !data?.length ? <p>No browser devices are registered.</p> : <ul className="device-list">{data.map((device: { id: string; device_label: string; endpoint_host: string; created_at: string; last_success_at: string | null; active: boolean }) => <li key={device.id} className="device-list__item">
      <div><strong>{device.device_label}</strong><p>{device.endpoint_host} · {device.active ? "Active" : "Disabled"}</p><p>Registered {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(device.created_at))}{device.last_success_at ? " · Last delivery confirmed" : ""}</p></div>
      {device.active ? <form action={deactivatePushDeviceAction}><input type="hidden" name="id" value={device.id} /><Button type="submit" kind="danger--tertiary" size="sm">Disable device</Button></form> : null}
    </li>)}</ul>}
    <p>Signing out disables the account’s current push subscriptions on this browser. The browser permission itself is controlled in browser settings.</p>
  </ContentColumn></PageContainer>;
}
