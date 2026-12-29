"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ComposedModal, ModalHeader, ModalBody } from "@carbon/react";
import { Add, Calendar, Currency, Dashboard, OverflowMenuHorizontal } from "@carbon/icons-react";
import type { AppRole } from "@/lib/auth/permissions";
import { canSeeDestination, financeSecondaryDestinations, primaryNavigation, settingsDestinations, quickCreateDestinations } from "@/lib/navigation/registry";

export function MobileBottomNavigation({ permissions, roleCode }: Readonly<{ permissions: readonly string[]; roleCode: AppRole }>) {
  const [sheet, setSheet] = useState<"create" | "more" | null>(null);
  const launcher = useRef<HTMLButtonElement | null>(null);
  const closeSheet = useCallback(() => {
    setSheet(null);
    window.requestAnimationFrame(() => launcher.current?.focus());
  }, []);
  useLayoutEffect(() => {
    if (!sheet) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeSheet(); } };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [sheet, closeSheet]);
  const pathname = usePathname();
  const visibleDestinations = [...primaryNavigation.flatMap((group) => group.destinations), ...financeSecondaryDestinations, ...settingsDestinations]
    .filter((item) => canSeeDestination(item, permissions, roleCode));
  const excluded = new Set(["/", "/bookings", "/finance"]);
  const seen = new Set<string>();
  const more = visibleDestinations.filter((item) => {
    if (excluded.has(item.href) || seen.has(item.href)) return false;
    seen.add(item.href);
    return true;
  });
  const dashboard = visibleDestinations.find((item) => item.href === "/");
  const bookings = visibleDestinations.find((item) => item.href === "/bookings");
  const finance = visibleDestinations.find((item) => item.href === "/finance");
  const create = quickCreateDestinations.filter((item) => canSeeDestination(item, permissions, roleCode));
  const items = sheet === "create" ? create : more;
  return <>
    <nav className="mobile-bottom-navigation" aria-label="Mobile navigation">
      {dashboard ? <Link href={dashboard.href} prefetch={false} aria-label="Home" aria-current={pathname === "/" ? "page" : undefined}><Dashboard size={20} /><small>Home</small></Link> : <button type="button" disabled><Dashboard size={20} /><small>Home</small></button>}
      {bookings ? <Link href={bookings.href} prefetch={false} aria-label="Bookings" aria-current={pathname.startsWith("/bookings") || pathname.startsWith("/outside-vanta") || pathname.startsWith("/calendar") ? "page" : undefined}><Calendar size={20} /><small>Bookings</small></Link> : <button type="button" disabled><Calendar size={20} /><small>Bookings</small></button>}
      <button type="button" aria-label="Create a record" aria-haspopup="dialog" aria-expanded={sheet === "create"} disabled={!create.length} onClick={(event) => { launcher.current = event.currentTarget; setSheet("create"); }}><Add size={20} /><small>Create</small></button>
      {finance ? <Link href={finance.href} prefetch={false} aria-label="Finance" aria-current={pathname.startsWith("/finance") || pathname.startsWith("/budgets") ? "page" : undefined}><Currency size={20} /><small>Finance</small></Link> : <button type="button" disabled><Currency size={20} /><small>Finance</small></button>}
      <button type="button" aria-label="More authorized destinations" aria-haspopup="dialog" aria-expanded={sheet === "more"} disabled={!more.length} onClick={(event) => { launcher.current = event.currentTarget; setSheet("more"); }}><OverflowMenuHorizontal size={20} /><small>More</small></button>
    </nav>
    <ComposedModal open={sheet !== null} className="mobile-action-sheet" launcherButtonRef={launcher} onClose={closeSheet} onBlurCapture={(event) => {
      // Carbon centers the next focused item in a scrolling modal on blur.
      // Firefox focuses links on pointer-down, moving the target before release.
      // Native focus scrolling keeps destinations visible; retain Carbon's trap
      // when focus moves outside the sheet.
      const next = event.relatedTarget;
      if (next instanceof HTMLElement && event.currentTarget.contains(next) && next.closest(".mobile-action-sheet__links")) event.stopPropagation();
    }}>
      <ModalHeader title={sheet === "create" ? "Create a record" : "More destinations"} closeModal={closeSheet} />
      <ModalBody><nav className="mobile-action-sheet__links" aria-label={sheet === "create" ? "Quick actions" : "Authorized destinations"}>
        {items.map((item) => <Link key={item.id} href={item.href} prefetch={false} onClick={closeSheet}>{item.label}</Link>)}
      </nav></ModalBody>
    </ComposedModal>
  </>;
}
