"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Button, MenuButton } from "@carbon/react";

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerSnapshot = () => false;

type ClientMenuButtonProps = Readonly<{
  label: string;
  children: ReactNode;
  className?: string;
  kind?: "primary" | "tertiary" | "ghost";
  size?: "sm";
  menuAlignment?: "top" | "top-start" | "top-end" | "bottom" | "bottom-start" | "bottom-end";
  title?: string;
  "aria-label"?: string;
}>;

/** Carbon MenuButton portals its menu only in the browser, which otherwise mismatches SSR markup. */
export function ClientMenuButton({ label, children, className, title, kind = "primary", size = "sm", menuAlignment = "bottom", ...accessibilityProps }: ClientMenuButtonProps) {
  const hydrated = useSyncExternalStore(subscribeToHydration, getHydratedSnapshot, getServerSnapshot);

  return <div className={className} title={title}>
    {hydrated ? <MenuButton label={label} className={className} kind={kind} size={size} menuAlignment={menuAlignment} {...accessibilityProps}>{children}</MenuButton> : <Button className="cds--menu-button__trigger" kind={kind} size={size} disabled aria-haspopup="menu" aria-expanded={false} {...accessibilityProps}>{label}</Button>}
  </div>;
}
