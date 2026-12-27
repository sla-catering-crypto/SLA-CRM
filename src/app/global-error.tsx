"use client";

import "./globals.scss";
import "@/styles/app.scss";
import { AppError } from "@/components/app-error";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en-IN" className="cds--g10">
      <body><main><AppError retry={retry} title="The application shell could not be loaded" /></main></body>
    </html>
  );
}
