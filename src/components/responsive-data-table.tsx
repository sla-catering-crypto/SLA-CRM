"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@carbon/react";
import type { ReactNode } from "react";

export interface ResponsiveTableRow {
  id: string;
  cells: ReactNode[];
}

export function ResponsiveDataTable({
  headers,
  rows,
  label,
}: Readonly<{ headers: string[]; rows: ResponsiveTableRow[]; label: string }>) {
  return (
    <div className="responsive-data-table" role="region" aria-label={label} tabIndex={0}>
      <div className="responsive-data-table__wide">
        <Table size="lg">
          <TableHead><TableRow>{headers.map((header) => <TableHeader key={header}>{header}</TableHeader>)}</TableRow></TableHead>
          <TableBody>{rows.map((row) => <TableRow key={row.id}>{row.cells.map((cell, index) => <TableCell key={`${row.id}-${headers[index]}`}>{cell}</TableCell>)}</TableRow>)}</TableBody>
        </Table>
      </div>
      <div className="responsive-data-table__cards">
        {rows.map((row) => <article className="responsive-data-card" key={row.id}>
          {row.cells.map((cell, index) => <div className="responsive-data-card__field" key={`${row.id}-${headers[index]}`}>
            <span className="responsive-data-card__label">{headers[index]}</span><span>{cell}</span>
          </div>)}
        </article>)}
      </div>
    </div>
  );
}
