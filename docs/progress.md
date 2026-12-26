# SLA_CRM Progress

## Current phase

Phase 2 is in progress under the approved Supabase Cloud-only architecture. Application and migration artifacts are prepared; hosted installation, owner bootstrap, security verification, and recovery remain pending.

## Phase tracker

| Phase | Status | Progress | Tests | Remaining Work |
|---|---|---:|---|---|
| 0 | COMPLETED | 100% | Phase 0 checks passed under Node 24. | None for Phase 0. |
| 1 | COMPLETED | 100% | Lint, typecheck, 7 unit tests, 9 Chromium E2E tests, 7 viewport widths in both themes, screenshot capture and production build passed. Integration suite has no cases yet. | Owner review; Phase 2 has not started. |
| 1.10 | COMPLETED | 100% | Full E2E: 157 passed, 1 screenshot-only skip in Firefox; actual Chromium 200% zoom test passed separately. 11 sizes × 2 themes × 6 routes in both browsers. Lint, typecheck, 7 unit tests and production build passed. | Assistive-technology review remains a release check. |
| 2 | IN_PROGRESS | 65% implementation; hosted verification pending | TypeScript, lint, 7 unit tests, 6 public E2E tests, build and high-severity audit passed. 5 hosted integration cases skipped. | Review hosted schema; install SQL; bootstrap owner; configure Auth and backup; verify isolation, MFA, recovery and restore. |
| 3 | NOT_STARTED | 0% | Not run | Customers, bookings, payments, advances and lifecycle. |
| 4 | NOT_STARTED | 0% | Not run | Outside Vanta wages and settlements. |
| 5 | NOT_STARTED | 0% | Not run | Finance, bills, allocations, owner movements and reconciliation. |
| 6 | NOT_STARTED | 0% | Not run | First-release integration, recovery and acceptance. |
| 7 | NOT_STARTED | 0% | Not run | Calendar, documents, reports, exports and sharing. |
| 8 | NOT_STARTED | 0% | Not run | PWA, push, notifications and budgets. |
| 9 | NOT_STARTED | 0% | Not run | Additional users and permissions. |
| 10 | NOT_STARTED | 0% | Not run | Advanced finance and final hardening. |

## Completed tasks

- Read the source instructions and full Development Plan revision 1.2. Inspected the Phase 0 repository and retained its working implementation.
- Verified the pinned Next.js 16.5.3, React 19.3.1, pnpm 10.31.0 and Carbon stack compatibility. Checks use Node 24 LTS. The existing ESLint peer metadata warnings are tracked in the known issues register.
- Implemented Carbon Sass, Carbon 2x Grid, IBM Plex configuration, token-based styling and Gray 10, Gray 100 and system theme selection with pre-hydration initialization.
- Implemented the nested workspace routes, responsive Carbon application shell, active side navigation, keyboard-operable mobile drawer, breadcrumbs, shared page primitives, tables, search, notifications, confirmation modal, network state and loading/empty/error states.
- Implemented a synthetic dashboard with the requested summary and overview sections. Data is identified as demonstration data; the screen does not calculate or post financial values.
- Implemented the UI-only multi-session booking prototype with independent session fields, RHF/Zod validation, add/remove menu rows and confirmed session removal. No customer or booking writes occur.
- Implemented opt-in, development-only IndexedDB recovery for the synthetic identity. The exact allowlist contains meal type, date, start/end time and expected/billable plate counts, with debounce, 24-hour expiry, version validation, restore/discard, malformed-data handling and storage error feedback. Production persistence is disabled until authenticated identity isolation exists.
- Added Phase 1 unit and Chromium E2E coverage. Browser checks cover navigation, themes, booking interactions, draft behavior and no-overflow behavior at 360, 390, 768, 1024, 1366, 1440 and 1920 pixels in both themes.
- Updated architecture, decisions, design system, component library, draft recovery, testing, known issues and this progress tracker.
- Phase 1.10: separated desktop rail and compact drawer states, fixed content offsets and grid gutters, normalized Carbon token spacing, redesigned the synthetic dashboard and summary cards, improved responsive tables and booking form, and retained safe draft recovery.
- Phase 1.10: verified all six implemented routes at 11 requested sizes in both themes using Chromium and Firefox, including navigation, focus, filtering, mobile record details and 200% effective desktop reflow. A separate real Chromium 200% page-zoom test passed. Captured and visually inspected ten screenshots under `docs/screenshots/phase-1.10/`. Full E2E run passed 157 cases with one intentional Firefox screenshot skip.
- Phase 2: added official Supabase SSR/JS packages, owner Auth/MFA/recovery routes, active owner/AAL2 guard, identity-scoped safe drafts, and a guarded business settings update. Local typecheck, lint, 7 unit tests, 6 public browser tests, production build and high-severity audit pass. Hosted integration cases remain skipped until installation.
- Phase 2: prepared ten SQL migrations, consolidated installer, owner bootstrap, policy assertions, encrypted DB/object backup tooling, and a disabled GitHub Actions schedule with failure issue alert. No hosted change or backup was executed.

## Pending tasks

- Review hosted schema and migration history before applying the prepared SQL.
- Create and verify the initial Auth user in Supabase Dashboard with a newly generated password; run the UUID/email-checked bootstrap script after migrations. Disable public signup, configure TOTP, recovery SMTP, redirect URLs and rate limits.
- Verify anonymous/non-owner RLS and Storage denial, owner AAL2 access, password recovery and session revocation in the hosted project.
- Provision independent encrypted database and private-object backup credentials, destination, schedule and failure alert; complete a sample isolated restore.

## Known issues

- The existing Supabase Cloud project and public local environment configuration are known. Authenticated CLI/Dashboard access and privileged backup credentials are unavailable to this workspace; the hosted schema and migration history remain uninspected.
- Full WCAG 2.2 AA conformance, assistive technology and production font network policy are not yet independently audited.
- Hosted integration tests are prepared but cannot run before migration installation and approved synthetic test identities.
- Headless Playwright verifies 200% effective viewport and real Chromium page zoom. A full assistive-technology audit remains a manual release check.

## Technical decisions

- Direct dependencies stay pinned; the pnpm lockfile is present. ESLint 10.17.0 runs successfully with Next.js 16.5.3; some bundled plugin peer ranges still report ESLint 9 as their maximum.
- Git is initialized on `main` and tracks `origin/main`; Phase 0/1 files are committed and pushed.
- Carbon theme preference uses `system`, `g10`, or `g100`; a pre-hydration script applies the root theme class.
- Playwright runs against Next.js development server because the safe-draft feature is intentionally disabled in production. The production build is verified separately.
- Phase 2 overrides the local setup: use only the existing Supabase Cloud project, official SSR/JS clients and a SQL Editor installation path when CLI authentication is absent. Docker and local PostgreSQL are not required.
- Phase 1.10 uses Carbon SideNav rail/overlay behavior with a 1056px shell breakpoint and container-based financial tile columns. Playwright now checks Chromium and Firefox; CI installs both browsers.
- See `docs/decisions.md` for recorded technical choices and open business gates.

## Business decisions

- No tax, invoicing, pricing, cancellation, or opening balance policy has been invented. See the open decision gates in `docs/decisions.md`.

## Database migration history

- Ten timestamped Phase 2 migrations and a consolidated SQL Editor installation script are prepared but **not applied**. No hosted migration history has been read yet.

## Security concerns

- Safe drafts now use the verified Auth UUID as their IndexedDB and opt-in key and still serialize only six non-sensitive fields. Logout clears the active user's draft on a best-effort basis; browser denial or another open tab may prevent deletion and must be reviewed on a trusted device.
- Compact navigation makes main content and non-menu header controls inert while its drawer is open, restores focus after close and contains keyboard focus within the drawer.
- Owner-only authentication, MFA gating, RLS, audit and private Storage are implemented in source/SQL but cannot be claimed effective until hosted installation and tests pass. The bill bucket has no read/upload policies until Phase 5.
- No secrets, customer records or production financial records were added.

## Phase 1 acceptance traceability

| Scope | Verification | Status |
|---|---|---|
| Carbon shell, shared components and nested routes | Build plus navigation/dashboard E2E | VERIFIED |
| Themes, persistence and system preference | Theme E2E and responsive theme matrix | VERIFIED |
| Synthetic dashboard and overview sections | Dashboard E2E and source review | VERIFIED |
| Booking sessions, menus and validation | Booking interaction and validation E2E | VERIFIED |
| Safe drafts and sensitive-data exclusion | Unit tests plus save/restore/denial E2E | VERIFIED |
| Required viewport widths and screenshots | 7-width, 2-theme E2E; screenshot artifacts | VERIFIED |
| Complete WCAG 2.2 AA conformance | No full assistive-technology audit performed | NOT_VERIFIED |

## Next development step

Finish Phase 2 hosted review and verification after Dashboard access is available. Do not begin Phase 3.

## Phase 2 acceptance traceability

| Scope | Evidence | Status |
|---|---|---|
| Existing Cloud-only project and SSR setup | `src/lib/supabase`, `src/proxy.ts`, `.env.example` | IMPLEMENTED locally |
| Owner Auth, MFA, recovery and protected routes | Auth pages/actions, owner guard, public browser suite | IMPLEMENTED locally; hosted flow NOT_VERIFIED |
| Default-deny RLS and private Storage | Migrations 001–010, policy assertions | PREPARED; hosted isolation NOT_VERIFIED |
| Audit and idempotency foundations | SQL functions and business-settings action | PREPARED; hosted execution NOT_VERIFIED |
| Independent encrypted database/object backups | Backup/verification scripts and runbook | PREPARED; schedule, alert and restore BLOCKED |

## Phase 1.10 acceptance traceability

| Scope | Verification | Status |
|---|---|---|
| Shell breakpoints and drawer/rail behavior | Chromium and Firefox geometry, focus and interaction tests | VERIFIED |
| Spacing, dashboard, tiles and tables | 11-size, 2-theme, 6-route matrix in both browsers; screenshot review | VERIFIED |
| Booking form and safe draft preservation | Responsive matrix plus prior Phase 1 draft E2E cases in both browsers | VERIFIED |
| Large INR and 200% desktop reflow | Automated amount, 2× DPR viewport and real Chromium page-zoom assertions | VERIFIED |
| Ten screenshot evidence files | Visual inspection and file check | VERIFIED |
| Real browser 200% page zoom | Disposable Chromium profile; reported viewport and dashboard/form bounds | VERIFIED |
