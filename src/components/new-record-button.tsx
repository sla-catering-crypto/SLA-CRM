"use client";

import Link from "next/link";
import { Button } from "@carbon/react";
import { Add } from "@carbon/icons-react";

export function NewRecordButton({ href, label, kind = "primary", showIcon = true }: Readonly<{
  href: string;
  label: string;
  kind?: "primary" | "tertiary";
  showIcon?: boolean;
}>) {
  return <Button as={Link} href={href} kind={kind} renderIcon={showIcon ? Add : undefined}>{label}</Button>;
}
