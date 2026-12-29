import { forwardRef, type AnchorHTMLAttributes } from "react";

export default forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }>(function FixtureLink({ onClick, prefetch: _prefetch, ...props }, ref) {
  void _prefetch;
  return <a {...props} ref={ref} onClick={(event) => { onClick?.(event); if (!event.defaultPrevented) { event.preventDefault(); window.dispatchEvent(new CustomEvent("ui-route", { detail: props.href })); } }} />;
});
