"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MenuItem } from "@carbon/react";
import { ClientMenuButton } from "./client-menu-button";
import type { AppRole } from "@/lib/auth/permissions";
import { canSeeDestination, moduleDestinationMatches, workspaceModuleForPath } from "@/lib/navigation/registry";

export function WorkspaceModuleNavigation({ permissions, roleCode }: Readonly<{ permissions: readonly string[]; roleCode: AppRole }>) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeModule = workspaceModuleForPath(pathname, searchParams.toString());
  if (!activeModule) return null;
  const destinations = activeModule.destinations.filter((item) => canSeeDestination(item, permissions, roleCode));
  const secondary = (activeModule.secondaryDestinations ?? []).filter((item) => canSeeDestination(item, permissions, roleCode));
  if (!destinations.length) return null;
  return <nav className="workspace-module-nav" aria-label={`${activeModule.label} sections`} data-module={activeModule.id}>
    <div className="workspace-module-nav__links">
      {destinations.map((item) => <Link key={item.id} href={item.href} prefetch={false} aria-current={moduleDestinationMatches(pathname, searchParams.toString(), item.href) ? "page" : undefined}>{item.label}</Link>)}
    </div>
    {secondary.length ? <ClientMenuButton label="More" kind="tertiary" size="sm" menuAlignment="bottom-end" aria-label={`More ${activeModule.label.toLowerCase()} sections`}>
      {secondary.map((item) => <MenuItem key={item.id} label={item.label} onClick={() => router.push(item.href)} />)}
    </ClientMenuButton> : null}
  </nav>;
}
