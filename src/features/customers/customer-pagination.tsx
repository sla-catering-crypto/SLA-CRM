"use client";

import { useRouter } from "next/navigation";
import { Pagination } from "@carbon/react";

export function CustomerPagination({ page, pageSize, total, query, sort }: { page: number; pageSize: number; total: number; query: string; sort: string }) {
  const router = useRouter();
  return <Pagination className="responsive-data-table__pagination" page={page} pageSize={pageSize} pageSizes={[pageSize]} totalItems={total} size="sm" onChange={({ page: nextPage }) => {
    const params = new URLSearchParams({ page: String(nextPage) });
    if (query) params.set("q", query);
    if (sort !== "name") params.set("sort", sort);
    router.push(`/customers?${params.toString()}`);
  }} />;
}
