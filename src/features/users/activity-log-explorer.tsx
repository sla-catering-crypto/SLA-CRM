"use client";

import { useState } from "react";
import { Button, Search, Select, SelectItem, TextInput } from "@carbon/react";
import { FilterPanel } from "@/components/filter-panel";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";

export interface ActivityLogRow {
  id: string;
  occurredAt: string;
  actor: string;
  target: string;
  action: string;
  module: string;
  details: string;
}

export function ActivityLogExplorer({ entries }: Readonly<{ entries: ActivityLogRow[] }>) {
  const [query, setQuery] = useState("");
  const [user, setUser] = useState("");
  const [module, setModule] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const users = [...new Set(entries.map((entry) => entry.actor))].sort();
  const modules = [...new Set(entries.map((entry) => entry.module))].sort();
  const actions = [...new Set(entries.map((entry) => entry.action))].sort();
  const filtered = entries.filter((entry) => {
    const haystack = `${entry.actor} ${entry.target} ${entry.action} ${entry.module} ${entry.details}`.toLocaleLowerCase("en-IN");
    const date = entry.occurredAt.slice(0, 10);
    return (!query || haystack.includes(query.trim().toLocaleLowerCase("en-IN")))
      && (!user || entry.actor === user) && (!module || entry.module === module) && (!action || entry.action === action)
      && (!from || date >= from) && (!to || date <= to);
  });
  const rows: ResponsiveTableRow[] = filtered.map((entry) => ({
    id: entry.id,
    searchText: `${entry.actor} ${entry.target} ${entry.action} ${entry.module} ${entry.details}`,
    cells: [new Date(entry.occurredAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), entry.actor, entry.action, entry.module, entry.target, entry.details],
  }));
  return <div className="activity-log-explorer">
    <Search labelText="Search activity" placeholder="Search action, user or details" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
    <FilterPanel><div className="activity-log-filters">
      <Select id="activity-user" labelText="User filter" value={user} onChange={(event) => setUser(event.currentTarget.value)}><SelectItem value="" text="All users" />{users.map((value) => <SelectItem key={value} value={value} text={value} />)}</Select>
      <Select id="activity-module" labelText="Module filter" value={module} onChange={(event) => setModule(event.currentTarget.value)}><SelectItem value="" text="All modules" />{modules.map((value) => <SelectItem key={value} value={value} text={value} />)}</Select>
      <Select id="activity-action" labelText="Action filter" value={action} onChange={(event) => setAction(event.currentTarget.value)}><SelectItem value="" text="All actions" />{actions.map((value) => <SelectItem key={value} value={value} text={value} />)}</Select>
      <TextInput id="activity-from" type="date" labelText="From" value={from} onChange={(event) => setFrom(event.currentTarget.value)} />
      <TextInput id="activity-to" type="date" labelText="To" value={to} onChange={(event) => setTo(event.currentTarget.value)} />
      <Button kind="tertiary" type="button" onClick={() => { setQuery(""); setUser(""); setModule(""); setAction(""); setFrom(""); setTo(""); }}>Reset filters</Button>
    </div></FilterPanel>
    <ResponsiveDataTable headers={["Date and time (IST)", "Actor", "Action", "Module", "Target", "Sanitized details"]} rows={rows} label="Activity log" pageSize={20} priorityColumns={[0,1,2]} />
    <p>{filtered.length} matching entries from the latest {entries.length} audit records.</p>
  </div>;
}
