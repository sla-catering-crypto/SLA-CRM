"use client";

import Link from "next/link";
import { Button } from "@carbon/react";

export function PageLinkButton({ href, label, kind = "primary" }: Readonly<{
  href: string;
  label: string;
  kind?: "primary" | "secondary" | "tertiary";
}>) {
  return <Button as={Link} href={href} kind={kind}>{label}</Button>;
}
