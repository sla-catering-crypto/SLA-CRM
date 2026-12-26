# Requirements Traceability Register

Source: `docs/SLA_CRM_Development_Plan.md`, revision 1.2, repository `AGENTS.md`, the approved Phase 1.10 request, and the Phase 2 Supabase Cloud override. The checkout originally supplied the plan as `SLA_CRM_Development_Plan(3).md`; a canonical-name copy is maintained for the documented path. Phase 2 is the current scope.

| Requirement | Planned phase | Evidence/artifact | Status |
|---|---:|---|---|
| R01: catering, Vanta, repeat customers, sessions, wages, advances/refunds/balances, shop costs, private bill photos, monthly summary | P3–P5 | Product screens, schema, tests | NOT_STARTED |
| R02: Carbon, Supabase, owner login, protected financial writes, audit, recovery, draft protection, overdue reminders | P1–P8 | UI, migrations, security and recovery tests | NOT_STARTED |
| R03: calendar, documents, reports, exports, sharing | P7 | Features and export/access tests | NOT_STARTED |
| R04: installable PWA, Web Push, reminders, budgets and alerts | P8 | PWA and notification tests | NOT_STARTED |
| R05: Super Admin additional profiles, four roles, invitations and permissions | P9 | Auth/RLS tests | NOT_STARTED |
| R06: monthly closing, advanced allocations, quote history, office uploads, recovery and reporting | P10 | Finance features and tests | NOT_STARTED |
| R07: future scope (automated WhatsApp, offline financial writes, inventory, OCR, GPS, native apps, portal, full accounting) | Future | Not in first release | NOT_STARTED |
| P0-A: inspect repository and preserve existing work | P0 | Empty unversioned checkout assessment; no existing app changes found | VERIFIED |
| P0-B: initialize pnpm, Next App Router, strict TypeScript, Carbon, Sass, lint and test foundation | P0 | package/config files, lockfile, sample Carbon page, CI | VERIFIED |
| P0-C: record decision gates | P0 | `docs/decisions.md` | VERIFIED |
| P0-D: create two-day fixture and booking-to-session schema diagram before forms | P0 | `tests/fixtures/two-day-wedding.json`, `docs/database.md` | VERIFIED |
| P0-E: verify clean install, Carbon production build and tests | P0 | `docs/progress.md` results | VERIFIED |
| P1.10-A: responsive shell at mobile, tablet and desktop breakpoints | P1.10 | `src/components/app-shell.tsx`, `src/styles/app.scss`, browser geometry tests | VERIFIED |
| P1.10-B: dashboard hierarchy, summary cards, responsive tables and booking form | P1.10 | Dashboard and component changes; screenshots | VERIFIED |
| P1.10-C: drawer focus, backdrop, resize, theme, overflow and real browser zoom reflow | P1.10 | `tests/e2e/phase-1.10.spec.ts` | VERIFIED |
| P1.10-D: ten screenshot evidence files and visual inspection | P1.10 | `docs/screenshots/phase-1.10/` | VERIFIED |
| P2-A: existing hosted Cloud project; no Docker/local database | P2 | `AGENTS.md`, `.env.example`, `docs/supabase-cloud-setup.md` | IMPLEMENTED locally |
| P2-B: ten timestamped migrations and consolidated SQL Editor installation | P2 | `supabase/migrations/`, `supabase/install_phase2.sql` | PREPARED, NOT_APPLIED |
| P2-C: verified single owner and disabled public signup | P2 | Dashboard procedure, `supabase/owner-bootstrap.sql` | BLOCKED on Dashboard action |
| P2-D: sign-in/out, recovery, MFA, session and role authorization | P2 | Auth pages/actions, proxy, owner guard | IMPLEMENTED locally; hosted verification pending |
| P2-E: default-deny RLS/private Storage, audit and mutation-request foundation | P2 | SQL migrations and policy checks | PREPARED, NOT_VERIFIED |
| P2-F: independent encrypted DB/object backups, failure monitoring and restore | P2 | Backup scripts and runbook | PREPARED; operational activation BLOCKED |

## Phase acceptance checklist

| Phase | Checklist |
|---|---|
| P0 | Inspect source and status; record technical/business gates; pin compatible toolchain; strict TS; Carbon/Sass; lint, test, CI; two-day fixture; booking-to-session diagram; clean install, tests, production build; report. |
| P1 | Gray 10/100 Carbon shell, mobile navigation, session row experience, allowlisted local drafts and recovery tests; no deferred actions. |
| P1.10 | Refine the responsive shell, dashboard, cards, tables and booking form; verify all six routes at 11 viewport sizes in both themes and capture ten screenshots. |
| P2 | Single-owner bootstrap, signup disabled, MFA/session protections, default-deny RLS/private Storage, audit/idempotency, independent encrypted backups and restore/failure checks. |
| P3 | Resolve tax/pricing gates; customer and multi-session booking/payment lifecycle; atomic writes, immutable records, idempotency, audit, completion and correction tests. |
| P4 | Outside Vanta and daily wages, one wage per worker-day, linked sessions, partial settlement and no implicit login. |
| P5 | Expenses/items, private bills, supplier dues, allocations, owner movements, month summary, IST recognition/cash reconciliation and relevant fixtures. |
| P6 | P1–P6 regression, restore counts/hashes, failed-backup alert, isolation/retry/concurrency checks, staging rehearsal and explicit owner acceptance before deployment. |
| P7 | Calendar, documents, quotes/receipts, previews, exports and customer/internal data separation. |
| P8 | Static-only offline fallback, install/update, opt-in push, scheduled/deduplicated notifications, budgets and alerts. |
| P9 | Invitations, role and permission enforcement, deactivation/revocation, audit, last-owner protection; full allowed/denied matrix. |
| P10 | Multi-booking allocations, quote history, period close/reopen, expanded exports/recovery/reports and full regression. |
