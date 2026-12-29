"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { MenuItem } from "@carbon/react";
import { ClientMenuButton } from "./client-menu-button";

export type PageAction = Readonly<{ label: string; href: string; download?: boolean }>;

export function PageActionsMenu({ primary, secondary = [] }: Readonly<{ primary: PageAction; secondary?: readonly PageAction[] }>) {
  const router = useRouter();
  return <div className="page-action-menu">
    {primary.download ? <a className="cds--btn cds--btn--primary" href={primary.href}>{primary.label}</a> : <Link className="cds--btn cds--btn--primary" href={primary.href}>{primary.label}</Link>}
    {secondary.length ? <ClientMenuButton label="More actions" kind="tertiary" size="sm" menuAlignment="bottom-end" aria-label="More page actions">
      {secondary.map((action) => <MenuItem key={`${action.href}:${action.label}`} label={action.label} onClick={() => action.download ? window.location.assign(action.href) : router.push(action.href)} />)}
    </ClientMenuButton> : null}
  </div>;
}
