"use client";

import { useEffect } from "react";

export function FormSafety() {
  useEffect(() => {
    const markDirty = (event: Event) => {
      const element = event.target as HTMLElement;
      const surface = element.closest<HTMLElement>("form,.cds--modal-content");
      if (!surface || (surface.getAttribute("method") ?? "").toLowerCase() === "get" || surface.hasAttribute("data-skip-unsaved-warning")) return;
      surface.dataset.slaUnsaved = "true";
      window.dispatchEvent(new Event("sla-form-dirty-change"));
    };
    const hasDirty = () => Boolean(document.querySelector('[data-sla-unsaved="true"]'));
    const beforeLeave = (event: BeforeUnloadEvent) => {
      if (!hasDirty()) return;
      event.preventDefault(); event.returnValue = "";
    };
    const navigate = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.hash && link.pathname === location.pathname || !hasDirty()) return;
      if (!window.confirm("You have unsaved changes. Leave this page and discard them?")) { event.preventDefault(); event.stopPropagation(); }
    };
    // Clear a dirty marker only after the component shows a successful result.
    // Submission itself may fail validation or lose its network connection.
    const observer = new MutationObserver((records) => {
      for (const record of records) for (const node of [record.target, ...record.addedNodes]) {
        if (!(node instanceof HTMLElement)) continue;
        const success = node.matches('.cds--inline-notification--success') ? node : node.querySelector('.cds--inline-notification--success');
        const form = success?.closest<HTMLElement>("form,.cds--modal-content");
        if (form) { delete form.dataset.slaUnsaved; window.dispatchEvent(new Event("sla-form-dirty-change")); }
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    document.addEventListener("input", markDirty, true); document.addEventListener("change", markDirty, true);
    document.addEventListener("click", navigate, true); window.addEventListener("beforeunload", beforeLeave);
    return () => { observer.disconnect(); document.removeEventListener("input", markDirty, true); document.removeEventListener("change", markDirty, true); document.removeEventListener("click", navigate, true); window.removeEventListener("beforeunload", beforeLeave); };
  }, []);
  return null;
}
