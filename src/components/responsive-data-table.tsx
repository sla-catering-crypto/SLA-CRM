"use client";

import { useState } from "react";
import { DataTable, Pagination, Search, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@carbon/react";
import type { ReactNode } from "react";

export interface ResponsiveTableRow {
  id: string;
  cells: ReactNode[];
  searchText?: string;
}

interface ResponsiveDataTableProps {
  headers: string[];
  rows: ResponsiveTableRow[];
  label: string;
  monetaryColumns?: number[];
  priorityColumns?: number[];
  searchable?: boolean;
  pageSize?: number;
}

export function ResponsiveDataTable({
  headers,
  rows,
  label,
  monetaryColumns = [],
  priorityColumns = [0, 1],
  searchable = false,
  pageSize,
}: Readonly<ResponsiveDataTableProps>) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedPageSize, setSelectedPageSize] = useState(pageSize ?? rows.length);
  const normalizedQuery = query.trim().toLocaleLowerCase("en-IN");
  const filteredRows = normalizedQuery
    ? rows.filter((row) => (row.searchText ?? row.cells.filter((cell) => typeof cell === "string" || typeof cell === "number").join(" ")).toLocaleLowerCase("en-IN").includes(normalizedQuery))
    : rows;
  const currentPage = pageSize ? Math.min(page, Math.max(1, Math.ceil(filteredRows.length / selectedPageSize))) : 1;
  const visibleRows = pageSize ? filteredRows.slice((currentPage - 1) * selectedPageSize, currentPage * selectedPageSize) : filteredRows;
  const tableHeaders = headers.map((header, index) => ({ key: `column-${index}`, header }));
  const dataRows = visibleRows.map((row) => ({
    id: row.id,
    ...Object.fromEntries(row.cells.map((cell, index) => [`column-${index}`, cell])),
  }));
  const primary = priorityColumns.filter((index) => index >= 0 && index < headers.length);
  const secondary = headers.map((_, index) => index).filter((index) => !primary.includes(index));

  const cardField = (row: ResponsiveTableRow, index: number) => <div className={`responsive-data-card__field${monetaryColumns.includes(index) ? " responsive-data-card__field--money" : ""}`} key={`${row.id}-${headers[index]}`}>
    <span className="responsive-data-card__label">{headers[index]}</span><span className="responsive-data-card__value">{row.cells[index]}</span>
  </div>;

  return (
    <div className="responsive-data-table">
      {searchable ? <Search className="responsive-data-table__search" labelText={`Search ${label.toLowerCase()}`} placeholder="Search events" value={query} onChange={(event) => { setQuery(event.currentTarget.value); setPage(1); }} /> : null}
      {filteredRows.length === 0 ? <p className="responsive-data-table__empty">No matching records.</p> : <>
        <div className="responsive-data-table__wide" role="region" aria-label={label} tabIndex={0}>
          <DataTable rows={dataRows} headers={tableHeaders} size="lg">
            {({ rows: tableRows, headers: renderedHeaders, getTableProps }) => <Table {...getTableProps()}>
              <TableHead><TableRow>{renderedHeaders.map((header, index) => <TableHeader className={monetaryColumns.includes(index) ? "responsive-data-table__money" : undefined} key={header.key}>{header.header}</TableHeader>)}</TableRow></TableHead>
              <TableBody>{tableRows.map((row) => <TableRow key={row.id}>{row.cells.map((cell, index) => <TableCell className={monetaryColumns.includes(index) ? "responsive-data-table__money" : undefined} key={cell.id}>{cell.value}</TableCell>)}</TableRow>)}</TableBody>
            </Table>}
          </DataTable>
        </div>
        <div className="responsive-data-table__cards" role="region" aria-label={`${label} cards`}>
          {visibleRows.map((row) => <article className="responsive-data-card" key={row.id}>
            {primary.map((index) => cardField(row, index))}
            {secondary.length > 0 ? <details className="responsive-data-card__details"><summary>More details</summary><div>{secondary.map((index) => cardField(row, index))}</div></details> : null}
          </article>)}
        </div>
      </>}
      {pageSize && filteredRows.length > 0 ? <Pagination
        className="responsive-data-table__pagination"
        page={currentPage}
        pageSize={selectedPageSize}
        pageSizes={[pageSize, Math.max(pageSize, 5), Math.max(pageSize, 10)]}
        totalItems={filteredRows.length}
        size="sm"
        onChange={({ page: nextPage, pageSize: nextPageSize }) => { setPage(nextPage); setSelectedPageSize(nextPageSize); }}
      /> : null}
    </div>
  );
}
