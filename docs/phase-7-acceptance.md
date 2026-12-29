# Phase 7 acceptance record

## Status

**IN_PROGRESS — local implementation and checks pass; hosted and authenticated acceptance remain incomplete.** Do not mark Phase 7 complete until migration 016 is reviewed and installed by the owner, its read-only verifier passes, and the hosted owner/RLS workflows below are checked.

## Implemented locally

| Requirement | Local evidence | Current result |
|---|---|---|
| Calendar views, session detail and IST display | `src/features/calendar`, `/calendar` | Implemented; hosted query not verified |
| Overlap display and owner acknowledgement | migration 016 and booking draft form | Implemented; hosted function replacement not verified |
| Quotation, confirmation and posted-payment receipt PDFs | `src/features/documents`, document routes | Implemented; hosted storage/RPC not verified |
| English/Telugu manual WhatsApp messages | `src/features/whatsapp` | Implemented; no message sent |
| Period-filtered financial reports and Carbon charts | `src/features/reports` | Implemented; hosted records not verified |
| CSV exports and report PDFs | `/api/reports/export`, `/api/reports/pdf` | Implemented; owner authorization not live-tested |
| Private document bucket, immutable snapshots and RPCs | migration 016 | Prepared only; not applied |
| Synthetic PDF rendering and visual review | three PDFs and page images under `artifacts/phase-7` | Verified locally: quotation 3 pages, confirmation 1 page, receipt 1 page; logo, Telugu glyphs, INR, pagination and page numbers visible |
| Owner-authenticated responsive views and charts | authenticated browser session unavailable | Not verified; no owner screenshots claimed |

## Hosted migration workflow

No Phase 7 SQL has been run. Confirm the hosted 001–015 app markers and inspect objects first. The standard Supabase migration history table is absent in the project diagnostics, so compare the repository app markers and object results. After explicit owner approval, run the complete `supabase/migrations/20261227001600_016_calendar_and_documents.sql` once in the Supabase SQL Editor. It is transactional and intentionally stops if the Phase 2–5 prerequisites or the exact Phase 3 confirmation function guard differ. Then run `supabase/manual/verify_phase7.sql` read-only. Do not change any finance posting gate and do not edit markers manually.

## Owner checks still required

1. Confirm migration 016 marker, all required columns/tables/functions/policies and the private bucket in the verifier.
2. Confirm owner can list, preview and download an issued synthetic PDF; confirm an unauthorized session cannot read it.
3. Issue a quotation for synthetic food subtotal ₹95,000 plus ₹1,900 vehicle charge; confirm total ₹96,900 and no ledger movement.
4. Confirm a synthetic eligible booking with ₹30,000 advance gives ₹66,900 outstanding; issue the confirmation PDF.
5. Generate a receipt repeatedly from the same posted synthetic payment; confirm one transaction and stable receipt snapshot. Verify a reversed transaction is visibly marked.
6. Check a three-session, two-day booking shows three session records, all linked to one booking.
7. Compare report, finance page, ledger and CSV totals for an identical date range using synthetic records.
8. Inspect the saved sample PDFs at 100% and 200% zoom on the owner's target devices. Local rendering found no clipped text or missing Telugu/INR glyphs, but the device-specific 200% check remains outstanding.
9. Verify the requested viewports (320, 360, 390, 768, 1024, 1366 and 1920px) and both Carbon themes after owner login.

## Sample PDFs

`artifacts/phase-7/synthetic-quotation.pdf`, `synthetic-confirmation.pdf` and `synthetic-receipt.pdf` use synthetic customer/event data and the official project logo. They are local test output only and are not uploaded to Supabase.

## Local test results

| Check | Result |
|---|---|
| ESLint | Passed |
| TypeScript | Passed |
| Unit suite | 67 passed; 21 skipped |
| Hosted integration suite | 21 skipped; no isolated hosted owner fixture is available |
| Public browser E2E | 8 passed across Chromium and Firefox |
| Production build | Passed; all Phase 7 routes included |
| Synthetic PDF render | Passed; quotation 3 pages, confirmation 1 page, receipt 1 page |

These local results do not establish hosted migration, RLS, storage authorization, authenticated report reconciliation or payment workflow acceptance. PNG page renders are stored beside each sample PDF.
