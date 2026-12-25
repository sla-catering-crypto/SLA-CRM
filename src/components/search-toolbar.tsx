"use client";

import { Search } from "@carbon/react";
import type { ReactNode } from "react";

export function SearchToolbar({
  label = "Search records",
  value,
  onChange,
  children,
}: Readonly<{ label?: string; value: string; onChange: (value: string) => void; children?: ReactNode }>) {
  return <div className="search-toolbar"><Search labelText={label} value={value} onChange={(event) => onChange(event.currentTarget.value)} />{children}</div>;
}
