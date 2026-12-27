"use client";

import { Button, InlineNotification } from "@carbon/react";

export function AppError({ retry, title = "This page could not be loaded" }: {
  retry: () => void;
  title?: string;
}) {
  return (
    <section className="app-error-page" role="alert">
      <h1>Something went wrong</h1>
      <InlineNotification
        kind="error"
        lowContrast
        hideCloseButton
        title={title}
        subtitle="Your saved records were not intentionally changed. Try loading this page again."
      />
      <Button onClick={retry}>Try again</Button>
    </section>
  );
}
