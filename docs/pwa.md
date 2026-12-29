# Phase 8 PWA

SLA CRM uses the Next.js App Router manifest and a small public service worker at `/sw.js`. The worker is registered by `PwaStatus` and serves `public/offline.html` only when a navigation request fails. It does not claim that a draft or transaction was saved.

## Cache boundary

The service worker's explicit cache allowlist contains the generic offline document and generated public icons. Navigation and all other requests use the network. It does not cache authenticated HTML, RSC payloads, Supabase responses, files, tokens or financial data. No offline financial queue exists. Approved booking session draft recovery remains in the existing account-scoped IndexedDB workflow and is removed on logout/discard according to that workflow.

## Updates and network state

An available service worker update is shown in the shell. It waits while any form is marked dirty; the owner activates it explicitly and the current page is not reloaded automatically. The install page offers a manual refresh action. `NetworkStatus` reports offline/online transitions and retry. Neither status implies that an interrupted save completed.

## Assets and verification

`scripts/generate-pwa-icons.mjs` derives the standard, maskable, Apple touch, notification badge and favicon images from `public/assets/logo.jpeg`. It keeps the source logo's proportions, applies a circular mask to a maroon field, and leaves maskable safe area around the logo. Regenerate with `pnpm pwa:icons` after an approved logo change.

Local public-browser checks verify the manifest identity, icon responses, generic offline page and service worker cache boundary in Chromium and Firefox. They do not verify installation on a physical phone or offline authenticated workflow behavior.
