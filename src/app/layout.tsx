import type { Metadata } from "next";
import Script from "next/script";
import { headers } from "next/headers";
import { FormSafety } from "@/components/form-safety";
import { ThemeProvider } from "@/features/theme/theme-provider";
import "@carbon/styles/css/styles.css";
import "./globals.scss";
import "@/styles/app.scss";
import "@/styles/responsive-audit.scss";

export const metadata: Metadata = {
  title: { default: "SLA CRM", template: "%s · SLA CRM" },
  description: "Sri Lakshmi Ammavari Catering Services CRM",
  applicationName: "Sri Lakshmi Ammavari Catering CRM",
  appleWebApp: { capable: true, title: "SLA CRM", statusBarStyle: "default" },
  icons: { icon: "/icons/favicon-48.png", apple: "/icons/apple-touch-icon.png" },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#6b101b" />
        <Script
          id="sla-theme-initializer"
          strategy="beforeInteractive"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(() => { try { const saved = localStorage.getItem("sla-crm.theme.v1"); const preference = saved === "g10" || saved === "g100" || saved === "system" ? saved : "system"; const dark = preference === "g100" || (preference === "system" && matchMedia("(prefers-color-scheme: dark)").matches); const root = document.documentElement; root.classList.add(dark ? "cds--g100" : "cds--g10"); root.dataset.themePreference = preference; root.dataset.carbonTheme = dark ? "g100" : "g10"; } catch { document.documentElement.classList.add("cds--g10"); } })();`,
          }}
        />
      </head>
      <body><ThemeProvider><FormSafety />{children}</ThemeProvider></body>
    </html>
  );
}
