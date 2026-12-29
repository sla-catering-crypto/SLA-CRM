"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "@carbon/react";
import { Download, Report, Settings, UserMultiple, Wallet } from "@carbon/icons-react";
import type { AppRole } from "@/lib/auth/permissions";
import { canSeeDestination, settingsDestinations, settingsGroups } from "@/lib/navigation/registry";

const groupIcons = { General: UserMultiple, Business: Settings, Team: UserMultiple, Security: Report, Notifications: Wallet, System: Download };

export function SettingsDirectory({ permissions, roleCode }: Readonly<{ permissions: readonly string[]; roleCode: AppRole }>) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("en-IN");
  const allowed = useMemo(() => settingsDestinations.filter((item) => canSeeDestination(item, permissions, roleCode)), [permissions, roleCode]);
  const matches = allowed.filter((item) => !term || `${item.label} ${item.description} ${item.keywords?.join(" ") ?? ""}`.toLocaleLowerCase("en-IN").includes(term));
  return <section className="settings-directory" aria-label="Settings directory">
    <div className="settings-directory__toolbar"><h2>Settings directory</h2><Search id="settings-search" size="sm" labelText="Search settings" placeholder="Search settings" value={query} onChange={(event) => setQuery(event.currentTarget.value)} onClear={() => setQuery("")} /></div>
    {settingsGroups.map((group) => {
      const entries = matches.filter((item) => item.group === group);
      if (!entries.length) return null;
      const Icon = groupIcons[group];
      return <section className="settings-directory__group" key={group} aria-labelledby={`settings-group-${group.toLowerCase()}`}>
        <h3 id={`settings-group-${group.toLowerCase()}`}>{group}</h3>
        <ul>{entries.map((item) => <li key={item.id}><Link href={item.href} prefetch={false}><Icon size={18} aria-hidden="true" /><span><strong>{item.label}</strong><small>{item.description}</small></span><span className="settings-directory__arrow" aria-hidden="true">›</span></Link></li>)}</ul>
      </section>;
    })}
    {term && !matches.length ? <p className="settings-directory__empty" role="status">No settings match “{query.trim()}”.</p> : null}
  </section>;
}
