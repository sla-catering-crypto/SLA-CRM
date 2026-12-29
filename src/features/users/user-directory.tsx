"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, Select, SelectItem, Tag } from "@carbon/react";
import { FilterPanel } from "@/components/filter-panel";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { formatDate } from "@/lib/format/india";
import type { ManagedProfile } from "./queries";

export function UserDirectory({ profiles }: Readonly<{ profiles: ManagedProfile[] }>) {
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("created");
  const visible = useMemo(() => profiles.filter((profile) => (!role || profile.role_code === role) && (!status || String(profile.active) === status)).sort((left, right) => {
    if (sort === "name") return left.display_name.localeCompare(right.display_name, "en-IN");
    if (sort === "role") return left.role_code.localeCompare(right.role_code) || left.display_name.localeCompare(right.display_name, "en-IN");
    return right.created_at.localeCompare(left.created_at);
  }), [profiles, role, sort, status]);
  const rows: ResponsiveTableRow[] = visible.map((profile) => ({
    id: profile.id,
    searchText: `${profile.profile_code} ${profile.display_name} ${profile.email} ${profile.mobile_number ?? ""} ${profile.role_code} ${profile.active ? "active" : "inactive"}`,
    cells: [<div key={`${profile.id}-name`} className="user-directory-identity"><span className="user-directory-avatar" aria-hidden="true">{profile.display_name.slice(0, 2).toUpperCase()}</span><div><strong>{profile.display_name}</strong><span className="user-directory-identity__email">{profile.email}</span><details><summary>Profile details</summary><dl><dt>Profile ID</dt><dd>{profile.profile_code}</dd><dt>Mobile</dt><dd>{profile.mobile_number ?? "Not provided"}</dd><dt>Created</dt><dd>{formatDate(profile.created_at)}</dd></dl></details></div></div>,
      { super_admin: "Super Admin", admin: "Admin", accountant: "Accountant", staff: "Staff" }[profile.role_code],
      <Tag key={`${profile.id}-status`} type={profile.active ? "green" : "red"}>{profile.active ? "Active" : "Inactive"}</Tag>, profile.last_sign_in_at ? formatDate(profile.last_sign_in_at) : "Never",
      <span key={`${profile.id}-actions`} className="user-directory-actions"><Link href={`/settings/users/${profile.id}`}>View profile</Link><Link href={`/settings/users/${profile.id}/edit`}>More actions</Link></span>],
  }));
  return <>
    <FilterPanel><div className="user-directory-filters">
      <Select id="users-role-filter" labelText="Filter by role" value={role} onChange={(event) => setRole(event.currentTarget.value)}><SelectItem value="" text="All roles" /><SelectItem value="super_admin" text="Super Admin" /><SelectItem value="admin" text="Admin" /><SelectItem value="accountant" text="Accountant" /><SelectItem value="staff" text="Staff" /></Select>
      <Select id="users-status-filter" labelText="Filter by status" value={status} onChange={(event) => setStatus(event.currentTarget.value)}><SelectItem value="" text="All statuses" /><SelectItem value="true" text="Active" /><SelectItem value="false" text="Inactive" /></Select>
      <Select id="users-sort" labelText="Sort profiles" value={sort} onChange={(event) => setSort(event.currentTarget.value)}><SelectItem value="created" text="Newest created" /><SelectItem value="name" text="Name A to Z" /><SelectItem value="role" text="Role, then name" /></Select>
      <Button kind="tertiary" type="button" onClick={() => { setRole(""); setStatus(""); setSort("created"); }}>Reset filters</Button>
    </div></FilterPanel>
    <ResponsiveDataTable headers={["Profile", "Role", "Status", "Last sign-in", "Actions"]} rows={rows} label="Managed profiles" searchable pageSize={10} priorityColumns={[0,1,2,4]} />
  </>;
}
