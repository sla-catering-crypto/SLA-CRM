import type { Metadata } from "next";
import Script from "next/script";
import { ThemeProvider } from "@/features/theme/theme-provider";
import "./globals.scss";
import "@/styles/app.scss";

export const metadata: Metadata = {
  title: "SLA CRM",
  description: "Sri Lakshmi Ammavari Catering Services CRM",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <Script
          id="sla-theme-initializer"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(() => { try { const saved = localStorage.getItem("sla-crm.theme.v1"); const preference = saved === "g10" || saved === "g100" || saved === "system" ? saved : "system"; const dark = preference === "g100" || (preference === "system" && matchMedia("(prefers-color-scheme: dark)").matches); const root = document.documentElement; root.classList.add(dark ? "cds--g100" : "cds--g10"); root.dataset.themePreference = preference; root.dataset.carbonTheme = dark ? "g100" : "g10"; } catch { document.documentElement.classList.add("cds--g10"); } })();`,
          }}
        />
      </head>
      <body><ThemeProvider>{children}</ThemeProvider></body>
    </html>
  );
}
