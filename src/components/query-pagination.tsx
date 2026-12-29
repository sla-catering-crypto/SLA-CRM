"use client";

import { usePathname, useRouter } from "next/navigation";
import { Pagination } from "@carbon/react";

/** Carbon pagination that preserves the current server-side filters in the URL. */
export function QueryPagination({
  page,
  pageSize,
  totalItems,
  query,
}: Readonly<{
  page: number;
  pageSize: number;
  totalItems: number;
  query: Record<string, string | undefined>;
}>) {
  const pathname = usePathname();
  const router = useRouter();

  return <Pagination
    className="responsive-data-table__pagination"
    page={page}
    pageSize={pageSize}
    pageSizes={[pageSize]}
    totalItems={totalItems}
    size="sm"
    onChange={({ page: nextPage }) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (key !== "page" && value) params.set(key, value);
      }
      if (nextPage > 1) params.set("page", String(nextPage));
      router.push(params.size ? `${pathname}?${params.toString()}` : pathname);
    }}
  />;
}
