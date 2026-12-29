"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Accordion, AccordionItem } from "@carbon/react";

const subscribe = (callback: () => void) => { const media = window.matchMedia("(max-width: 41.99rem)"); media.addEventListener("change", callback); return () => media.removeEventListener("change", callback); };
export function FilterPanel({ children, title = "Filters" }: { children: ReactNode; title?: string }) {
  const compact = useSyncExternalStore(subscribe, () => window.matchMedia("(max-width: 41.99rem)").matches, () => false);
  const [expanded, setExpanded] = useState<boolean | null>(null);
  return <Accordion className="filter-panel"><AccordionItem title={title} open={expanded ?? !compact} onHeadingClick={({ isOpen }) => setExpanded(isOpen)}>{children}</AccordionItem></Accordion>;
}
