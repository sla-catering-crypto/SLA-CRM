"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "@carbon/react";
import type { AppRole } from "@/lib/auth/permissions";
import { canSeeDestination, financeSecondaryDestinations, primaryNavigation, settingsDestinations } from "@/lib/navigation/registry";

export function GlobalRouteSearch({ permissions, roleCode }: Readonly<{ permissions: readonly string[]; roleCode: AppRole }>) {
  const [query, setQuery] = useState("");
  const choices = useMemo(() => {
    const unique = new Map<string, { label: string; href: string; keywords?: readonly string[] }>();
    [...primaryNavigation.flatMap((group) => group.destinations), ...financeSecondaryDestinations, ...settingsDestinations]
      .filter((item) => canSeeDestination(item, permissions, roleCode))
      .forEach((item) => { if (!unique.has(item.href)) unique.set(item.href, item); });
    return [...unique.values()];
  }, [permissions, roleCode]);
  const term = query.trim().toLocaleLowerCase("en-IN");
  const matches = term ? choices.filter((item) => `${item.label} ${item.keywords?.join(" ") ?? ""}`.toLocaleLowerCase("en-IN").includes(term)).slice(0, 5) : [];
  return <div className="global-route-search">
    <Search id="global-route-search" size="sm" labelText="Search pages" placeholder="Search pages" value={query} onChange={(event) => setQuery(event.currentTarget.value)} onClear={() => setQuery("")} aria-expanded={Boolean(matches.length)} aria-controls="global-route-search-results" />
    {matches.length ? <ul id="global-route-search-results" className="global-route-search__results" aria-label="Matching pages">
      {matches.map((item) => <li key={item.href}><Link href={item.href} prefetch={false} onClick={() => setQuery("")}>{item.label}</Link></li>)}
    </ul> : null}
    {term && !matches.length ? <div className="global-route-search__empty" role="status">No matching pages</div> : null}
  </div>;
}
