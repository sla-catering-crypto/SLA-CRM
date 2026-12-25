"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ThemePreference = "system" | "g10" | "g100";

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: "g10" | "g100";
  setPreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = "sla-crm.theme.v1";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveTheme(preference: ThemePreference): "g10" | "g100" {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "g100" : "g10";
}

export function ThemeProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"g10" | "g100">("g10");

  const applyPreference = useCallback((nextPreference: ThemePreference) => {
    const nextTheme = resolveTheme(nextPreference);
    const root = document.documentElement;
    root.classList.toggle("cds--g100", nextTheme === "g100");
    root.classList.toggle("cds--g10", nextTheme === "g10");
    root.dataset.themePreference = nextPreference;
    root.dataset.carbonTheme = nextTheme;
    setPreferenceState(nextPreference);
    setResolvedTheme(nextTheme);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextPreference);
    } catch {
      // Theme still changes for this page even when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    const initial = stored === "g10" || stored === "g100" || stored === "system" ? stored : "system";

    const sync = () => {
      const theme = resolveTheme(initial);
      document.documentElement.classList.toggle("cds--g100", theme === "g100");
      document.documentElement.classList.toggle("cds--g10", theme === "g10");
      document.documentElement.dataset.themePreference = initial;
      document.documentElement.dataset.carbonTheme = theme;
      setPreferenceState(initial);
      setResolvedTheme(theme);
    };
    sync();
    const onSystemThemeChange = () => {
      if (document.documentElement.dataset.themePreference !== "system") return;
      const theme = resolveTheme("system");
      document.documentElement.classList.toggle("cds--g100", theme === "g100");
      document.documentElement.classList.toggle("cds--g10", theme === "g10");
      document.documentElement.dataset.carbonTheme = theme;
      setResolvedTheme(theme);
    };
    media.addEventListener("change", onSystemThemeChange);
    return () => media.removeEventListener("change", onSystemThemeChange);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      setPreference: applyPreference,
      toggleTheme: () => applyPreference(resolvedTheme === "g10" ? "g100" : "g10"),
    }),
    [applyPreference, preference, resolvedTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider.");
  return context;
}
