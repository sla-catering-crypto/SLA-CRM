"use client";

import { useState } from "react";
import { DataTable, Pagination, Search, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@carbon/react";
import type { ReactNode } from "react";
import { BulkRecordActions } from "@/features/records/bulk-record-actions";
import type { RecordLifecycleAction, RecordLifecycleType } from "@/features/records/actions";

export interface ResponsiveTableRow {
  id: string;
  selectionId?: string;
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
  recordType?: RecordLifecycleType;
  bulkActions?: RecordLifecycleAction[];
  userEmail?: string;
}

export function ResponsiveDataTable({
  headers,
  rows,
  label,
  monetaryColumns = [],
  priorityColumns = [0, 1],
  searchable = false,
  pageSize,
  recordType,
  bulkActions,
  userEmail,
}: Readonly<ResponsiveDataTableProps>) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedPageSize, setSelectedPageSize] = useState(pageSize ?? rows.length);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const normalizedQuery = query.trim().toLocaleLowerCase("en-IN");
  const filteredRows = normalizedQuery
    ? rows.filter((row) => (row.searchText ?? row.cells.filter((cell) => typeof cell === "string" || typeof cell === "number").join(" ")).toLocaleLowerCase("en-IN").includes(normalizedQuery))
    : rows;
  const currentPage = pageSize ? Math.min(page, Math.max(1, Math.ceil(filteredRows.length / selectedPageSize))) : 1;
  const visibleRows = pageSize ? filteredRows.slice((currentPage - 1) * selectedPageSize, currentPage * selectedPageSize) : filteredRows;
  const selectable = Boolean(recordType && bulkActions?.length);
  const tableHeaders = headers.map((header, index) => ({ key: `column-${index}`, header }));
  if (selectable) tableHeaders.push({ key: "column-select", header: "Select" });
  const availablePageSizes = pageSize
    ? [...new Set([pageSize, Math.max(pageSize * 2, 25), Math.max(pageSize * 5, 50)])]
    : [];
  const dataRows = visibleRows.map((row) => ({
    id: row.id,
    ...Object.fromEntries(row.cells.map((cell, index) => [`column-${index}`, cell])),
    ...(selectable ? { "column-select": <input type="checkbox" aria-label={`Select ${row.searchText ?? row.id}`} checked={selectedIds.includes(row.selectionId ?? row.id)} onChange={(event) => { const checked = event.currentTarget.checked; const id = row.selectionId ?? row.id; setSelectedIds((current) => checked ? [...new Set([...current, id])] : current.filter((selectedId) => selectedId !== id)); }} /> } : {}),
  }));
  const primary = priorityColumns.filter((index) => index >= 0 && index < headers.length);
  const secondary = headers.map((_, index) => index).filter((index) => !primary.includes(index));

  const cardField = (row: ResponsiveTableRow, index: number) => <div className={`responsive-data-card__field${monetaryColumns.includes(index) ? " responsive-data-card__field--money" : ""}`} key={`${row.id}-${headers[index]}`}>
    <span className="responsive-data-card__label">{headers[index]}</span><span className="responsive-data-card__value">{row.cells[index]}</span>
  </div>;

  return (
    <div className="responsive-data-table">
      {searchable ? <Search className="responsive-data-table__search" labelText={`Search ${label.toLowerCase()}`} placeholder={`Search ${label.toLowerCase()}`} value={query} onChange={(event) => { setQuery(event.currentTarget.value); setPage(1); setSelectedIds([]); }} /> : null}
      {selectable ? <div className="responsive-data-table__bulk">
        <label className="responsive-data-table__select-page"><input type="checkbox" checked={visibleRows.length > 0 && visibleRows.every((row) => selectedIds.includes(row.selectionId ?? row.id))} onChange={(event) => { const checked = event.currentTarget.checked; const visibleIds = visibleRows.map((row) => row.selectionId ?? row.id); setSelectedIds((current) => checked ? [...new Set([...current, ...visibleIds])] : current.filter((id) => !visibleIds.includes(id))); }} /> Select current page</label>
        <BulkRecordActions entityType={recordType!} entityIds={selectedIds} userEmail={userEmail} actions={bulkActions!} onDone={() => setSelectedIds([])} />
      </div> : null}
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
            {selectable ? <label className="responsive-data-card__select"><input type="checkbox" checked={selectedIds.includes(row.selectionId ?? row.id)} aria-label={`Select ${row.searchText ?? row.id}`} onChange={(event) => { const checked = event.currentTarget.checked; const id = row.selectionId ?? row.id; setSelectedIds((current) => checked ? [...new Set([...current, id])] : current.filter((selectedId) => selectedId !== id)); }} /> Select record</label> : null}
            {primary.map((index) => cardField(row, index))}
            {secondary.length > 0 ? <details className="responsive-data-card__details"><summary>More details</summary><div>{secondary.map((index) => cardField(row, index))}</div></details> : null}
          </article>)}
        </div>
      </>}
      {pageSize && filteredRows.length > 0 ? <Pagination
        className="responsive-data-table__pagination"
        page={currentPage}
        pageSize={selectedPageSize}
        pageSizes={availablePageSizes}
        totalItems={filteredRows.length}
        size="sm"
        onChange={({ page: nextPage, pageSize: nextPageSize }) => { setPage(nextPage); setSelectedPageSize(nextPageSize); }}
      /> : null}
    </div>
  );
}
