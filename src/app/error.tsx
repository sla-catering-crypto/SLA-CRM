"use client";

import { AppError } from "@/components/app-error";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return <main><AppError retry={retry} /></main>;
}
