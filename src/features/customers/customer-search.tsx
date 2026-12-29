"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Search, Select, SelectItem } from "@carbon/react";

export function CustomerSearch({ initialQuery, initialSort }: { initialQuery: string; initialSort: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState(initialSort);
  const router = useRouter();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (sort !== "name") params.set("sort", sort);
    router.push(params.size ? `/customers?${params.toString()}` : "/customers");
  };
  return <form method="get" className="search-toolbar" onSubmit={submit}>
    <Search labelText="Search customers by name, mobile number or code" placeholder="Name, mobile number or customer code" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
    <Select id="customer-sort" labelText="Sort customers" value={sort} onChange={(event) => setSort(event.currentTarget.value)}><SelectItem value="name" text="Name" /><SelectItem value="recent" text="Recently added" /><SelectItem value="code" text="Customer code" /></Select>
    <Button type="submit">Search</Button>
    {query || sort !== "name" ? <Button type="button" kind="tertiary" onClick={() => { setQuery(""); setSort("name"); router.push("/customers"); }}>Clear</Button> : null}
  </form>;
}
