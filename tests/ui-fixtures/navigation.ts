import { useSyncExternalStore } from "react";

const emit = () => window.dispatchEvent(new Event("ui-navigation"));
const subscribe = (fn: () => void) => { window.addEventListener("ui-navigation", fn); return () => window.removeEventListener("ui-navigation", fn); };
export const usePathname = () => useSyncExternalStore(subscribe, () => new URL(window.location.href).searchParams.get("path") ?? "/", () => "/");
export const useRouter = () => ({ push: (path: string) => { window.dispatchEvent(new CustomEvent("ui-route", { detail: path })); }, replace: (path: string) => { window.dispatchEvent(new CustomEvent("ui-route", { detail: path })); }, refresh: emit, back: emit, prefetch: async () => undefined });
export const useSearchParams = () => new URLSearchParams(window.location.search);
export const redirect = (path: string) => { throw new Error(`Fixture redirect: ${path}`); };
