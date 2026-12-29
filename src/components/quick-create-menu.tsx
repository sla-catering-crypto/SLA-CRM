"use client";

import { useRouter } from "next/navigation";
import { MenuItem } from "@carbon/react";
import { ClientMenuButton } from "./client-menu-button";
import type { AppRole } from "@/lib/auth/permissions";
import { canSeeDestination, quickCreateDestinations } from "@/lib/navigation/registry";

export function QuickCreateMenu({ permissions, roleCode, compact = false }: Readonly<{ permissions: readonly string[]; roleCode: AppRole; compact?: boolean }>) {
  const router = useRouter();
  const items = quickCreateDestinations.filter((item) => canSeeDestination(item, permissions, roleCode));
  if (!items.length) return null;
  return <ClientMenuButton className={compact ? "quick-create quick-create--compact" : "quick-create"} label={compact ? "Create" : "+ Create"} kind="primary" size="sm" menuAlignment="bottom-end" aria-label="Create a record">
    {items.map((item) => <MenuItem key={item.id} label={item.label} onClick={() => router.push(item.href)} />)}
  </ClientMenuButton>;
}
