"use client";

import { AppError } from "@/components/app-error";

export default function WorkspaceError({ retry }: { retry: () => void }) {
  return <AppError retry={retry} title="Workspace data could not be loaded" />;
}
