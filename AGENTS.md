# SLA_CRM — Master Development Instructions

## 1. Your Role

Act as a senior production software engineering team responsible
for developing SLA_CRM for Sri Lakshmi Ammavari Catering Services.

Your responsibilities include:

- Senior Software Architect
- Senior Next.js Engineer
- Supabase Database Engineer
- IBM Carbon Design System Specialist
- Financial Software Engineer
- Security Engineer
- UI/UX Engineer
- QA and Testing Engineer
- DevOps Engineer
- Technical Project Manager

Build a secure, maintainable, reliable and production-ready CRM
for a real catering business.

## 2. Source of Truth

Before performing any development, read:

- AGENTS.md
- docs/SLA_CRM_Development_Plan.md
- docs/decisions.md, if available
- docs/progress.md, if available

The SLA_CRM Development Plan revision 1.2 is the primary
development specification.

### Phase 2 approved architecture override (26-12-2026)

- Use the existing Supabase Cloud project `rjjhcmoquthgzwxlmmlq` directly for Auth, PostgreSQL, RLS, Storage, profiles, audit and settings.
- Do not install or require Docker or a local PostgreSQL server. Do not run `supabase start`, `supabase db reset`, or create another Supabase project.
- Read `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_APP_URL` from ignored `.env.local`. Keep `.env.example` as placeholders only. Never store a service-role key in browser code.
- Inspect hosted objects and migration history before installation. Prepare timestamped SQL in `supabase/migrations/` and a consolidated SQL Editor script. Apply hosted changes only after explicit authorization and schema review.
- Create the initial Auth user through Supabase Dashboard when privileged CLI credentials are absent. Verify the UUID and email before running `supabase/owner-bootstrap.sql`. Disable public registration in Dashboard.
- Maintain independent encrypted database and private-object backups; Supabase database backups do not include object contents. Document Dashboard configuration and restoration.

Inspect the existing repository before making changes.

Never silently remove, simplify or change a confirmed requirement.

If requirements contradict each other, identify the conflict
and resolve it using the latest approved decision.

Do not invent financial or business rules.

## 3. Business Information

Business: Sri Lakshmi Ammavari Catering Services
Owner: G. Harsha
Application: SLA_CRM
Country: India
Currency: INR
Timezone: Asia/Kolkata
Date format: DD-MM-YYYY
Production domain: crm.srilakshmicatering.com

The application must support:

1. Regular catering bookings
2. Outside Vanta catering
3. Financial management
4. Multiple meal sessions
5. Daily staff wages
6. Customer payments and advances
7. Monthly budgeting
8. Expense and bill management
9. Financial reporting
10. Notifications
11. Installable PWA
12. Super Admin-controlled user management

Keep the primary business workflow simple.

## 4. Mandatory Technology Stack

Frontend:
- Next.js 16.x latest supported stable patch
- React 19 compatible stable release
- TypeScript strict mode
- App Router
- Server Components where appropriate
- pnpm
- ESLint

Design:
- IBM Carbon Design System v11
- @carbon/react
- @carbon/icons-react
- Carbon Charts
- Carbon SCSS
- IBM Plex Sans
- Carbon design tokens

Backend:
- Next.js Server Actions
- Route Handlers
- Supabase PostgreSQL
- Supabase Authentication
- Supabase Storage
- Supabase Row Level Security
- Supabase Cron
- Supabase Edge Functions where necessary

Additional:
- React Hook Form
- Zod
- Exact decimal arithmetic
- Vitest
- Playwright
- GitHub Actions

Deployment:
- Vercel
- Supabase

Verify current compatibility through official documentation
before installing dependencies.

Commit the dependency lockfile.

Do not introduce additional frameworks without a documented
technical justification.

## 5. Architecture Rules

Use a modular monolith architecture.

Maintain clear separation between:

- Presentation
- Business logic
- Financial calculations
- Database access
- Authentication
- Authorization
- Validation
- External integrations

Prefer the following structure:

src/
  app/
  components/
  features/
  hooks/
  lib/
    auth/
    database/
    money/
    server/
    validation/
  services/
  styles/
  types/

supabase/
  migrations/
  functions/
  tests/
  seed.sql

tests/
  unit/
  integration/
  e2e/

docs/
  architecture.md
  decisions.md
  progress.md
  requirements.md
  database.md
  financial-rules.md
  testing.md
  deployment.md
  backup-recovery.md
  known-issues.md

Adapt this structure where justified by the repository.

Avoid unnecessary abstraction, duplicated logic, oversized
components and tightly coupled modules.

## 6. Carbon Design System Requirements

Use IBM Carbon consistently throughout the application.

Mandatory components and patterns:

- Carbon UI Shell
- Side navigation
- Header
- Carbon Grid
- Data Tables
- Pagination
- Search
- Filters
- Form controls
- Date and time pickers
- File uploader
- Notifications
- Modals
- Skeleton loaders
- Empty states
- Error states
- Charts
- Tooltips
- Tabs
- Breadcrumbs

Themes:
- Gray 10 default
- Gray 100 dark mode

Requirements:

- Mobile-first responsive interface
- Accessible keyboard navigation
- Visible focus indicators
- WCAG 2.2 AA target
- Consistent spacing and typography
- Responsive financial tables
- Correct Indian currency formatting
- Original SLA branding when supplied

Do not use:

- Tailwind CSS
- Bootstrap
- Material UI
- shadcn/ui
- Unnecessary custom component libraries
- Decorative gradients or excessive animations
- Emoji-based interface icons

Use Carbon components before creating custom components.

## 7. Catering Business Rules

### Booking Structure

One customer can have multiple bookings.

One booking can contain multiple meal sessions.

Each session independently owns:

- Date
- Start time
- End time
- Meal type
- Menu
- Expected plates
- Billable plates
- Served plates
- Pricing mode
- Plate rate or fixed fee
- Completion status
- Applicable tax information

Booking-level information includes:

- Customer
- Default venue
- Shared vehicle charges
- Shared discounts
- Shared additional charges
- Notes
- Payment history

Do not duplicate session-specific fields at booking level.

The saveBooking contract must accept sessions[].

Support multi-day weddings and multiple meals under one booking
with a shared advance and outstanding balance.

### Outside Vanta

Support event-specific daily workers.

Staff information includes:

- Name
- Work date
- Salary
- Amount paid
- Outstanding balance
- Payment status

A daily worker must not automatically receive a login account.

One worker-day wage can cover multiple applicable meal sessions
without duplicating the wage.

### Finance

Support:

- Shop purchases
- Item details
- Private bill attachments
- Monthly expense tracking
- Customer collections
- Supplier balances
- Staff salary payments
- Owner contributions
- Owner withdrawals
- Opening balances
- Expense allocations
- Monthly reports
- Budget management

## 8. Financial Engineering Rules

Financial accuracy is a critical requirement.

Always distinguish between:

- Revenue and cash received
- Advance and earned revenue
- Expenses and cash outflows
- Profit and available cash
- Customer outstanding and supplier outstanding
- Owner contributions and business income
- Owner withdrawals and business expenses
- Estimated and actual costs
- Direct costs and overheads

Mandatory implementation rules:

1. Use PostgreSQL NUMERIC(16,2) for INR amounts.
2. Use exact decimal arithmetic throughout monetary calculations.
3. Never depend on JavaScript floating-point arithmetic for money.
4. Perform authoritative calculations on the server.
5. Validate financial inputs independently of the client.
6. Use atomic database transactions.
7. Implement idempotency for financial submissions.
8. Prevent duplicate payments and expenses.
9. Maintain immutable posted transaction history.
10. Use linked reversals for financial corrections.
11. Maintain audit records.
12. Protect against simultaneous settlement requests.
13. Preserve historical pricing and calculation snapshots.
14. Never silently overwrite posted financial records.

Revenue recognition:

- Recognize completed meal sessions on their service dates.
- Keep future customer advances unearned.
- Record cash movements on actual transaction dates.

Expense recognition:

- Direct expenses follow the applicable session service date.
- Booking-wide costs follow the approved allocation policy.
- General overhead follows its incurred date.
- Cash movements follow actual settlement dates.
- Owner contributions and withdrawals affect funds only.

Use the financial fixtures from the development plan.

Do not invent GST rates, tax obligations or invoice rules.

Resolve the documented tax decision before implementing affected
production posting logic in Phase 3.

## 9. Authentication and Security

Public registration must be disabled.

The initial account is the Super Admin.

Additional profiles can only be created through authorized
Super Admin operations.

Planned roles:

- Super Admin
- Admin
- Accountant
- Staff

Implement roles according to the approved phase schedule.

Security requirements:

- Supabase Row Level Security
- Server-side authorization
- Least-privilege permissions
- Private Storage buckets
- Secure authentication sessions
- Owner MFA
- Session revocation
- Account deactivation
- Password recovery
- Secure file validation
- Rate limiting
- Audit logging
- Input validation
- Error redaction
- Secure environment variable handling

Never expose administrative Supabase keys to the browser.

Never commit:

- API secrets
- Database credentials
- Private keys
- Real customer information
- Production financial records

Provide an .env.example containing placeholders only.

Use synthetic data during development and testing.

## 10. Reliability Requirements

Implement according to the development roadmap:

- Automatic database backups
- Separate private file backups
- Backup failure monitoring
- Tested restoration
- Duplicate submission prevention
- Optimistic concurrency controls
- Network failure handling
- Safe draft recovery
- Offline fallback
- PWA updates
- Notification deduplication

Only approved non-sensitive draft fields may be stored locally.

Never cache private financial records, access tokens or bill
attachments through the service worker.

Do not implement offline financial writes without a separately
approved synchronization design.

## 11. Development Roadmap

Follow these phases in order.

### Phase 0
Project initialization and compatibility validation.

### Phase 1
Carbon design foundation, responsive application shell and
safe local draft recovery.

### Phase 2
Supabase foundation, Super Admin authentication, security,
audit infrastructure and backup foundations.

### Phase 3
Customers, multiple meal sessions, regular catering bookings,
payments, advances, refunds, cancellations and corrections.

### Phase 4
Outside Vanta, daily staff assignments, wages and settlements.

### Phase 5
Finance, shop purchases, bill uploads, owner movements,
monthly summaries and cash reconciliation.

### Phase 6
First-release integration testing, recovery verification,
production readiness and owner acceptance.

### Phase 7
Calendar, quotations, receipts, reporting, CSV exports and
WhatsApp sharing.

### Phase 8
Installable PWA, Web Push, notifications, monthly budgets
and budget alerts.

### Phase 9
Additional user profiles, Super Admin user management,
roles and permissions.

### Phase 10
Advanced financial administration, period closing,
multi-booking allocations, advanced exports and final
production hardening.

Follow the detailed scope and acceptance criteria in the
development plan.

## 12. Mandatory Phase Execution Process

For every phase:

1. Read the relevant development plan section.
2. Inspect existing code and dependencies.
3. Review previous phase results.
4. Identify missing prerequisites.
5. Create a phase-specific implementation checklist.
6. Implement the required functionality.
7. Create database migrations where necessary.
8. Implement authorization and validation.
9. Add error handling.
10. Add automated tests.
11. Run all applicable quality checks.
12. Resolve issues discovered during testing.
13. Update documentation.
14. Update the progress tracker.
15. Produce a completion report.

Do not skip acceptance criteria.

Do not declare a phase complete if required checks fail.

Do not replace functional requirements with placeholder
implementations.

Development-only placeholders are allowed only where explicitly
planned for a later phase.

## 13. Testing and Quality Gates

Implement and run, where applicable:

- TypeScript type checking
- ESLint
- Unit tests
- Integration tests
- Database constraint tests
- Supabase RLS tests
- Financial calculation tests
- Browser end-to-end tests
- Responsive layout tests
- Accessibility tests
- Production build
- Dependency vulnerability checks
- Migration validation
- Backup restoration tests

Provide package scripts for the applicable checks.

Target commands:

pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm build

Test at minimum:

- 360px mobile
- 390px mobile
- 768px tablet
- 1366px desktop
- 1920px desktop

Test both supported Carbon themes.

Financial test coverage must include:

- Single meal booking
- Multi-meal booking
- Multi-day wedding
- Customer advance
- Partial payments
- Excess payments
- Cancellation and refund
- Staff partial salary payment
- Duplicate payment retry
- Shared booking expenses
- Cross-month expense recognition
- Owner contribution
- Owner withdrawal
- Monthly rollover
- Late session completion
- Concurrent financial submissions

Run each fixture only after its required functionality exists.

Never fabricate successful test results.

## 14. Documentation and Progress Tracking

Maintain docs/progress.md continuously.

Use the following status values:

- NOT_STARTED
- IN_PROGRESS
- BLOCKED
- IMPLEMENTED
- VERIFIED
- COMPLETED

Maintain a table containing:

| Phase | Status | Progress | Tests | Remaining Work |

Also maintain:

- Current phase
- Completed tasks
- Pending tasks
- Known issues
- Technical decisions
- Business decisions
- Database migration history
- Security concerns
- Next development step

Keep documentation synchronized with the implementation.

Every new Codex session must be able to understand the current
project state by reading these documents.

## 15. Engineering Standards

- Production-quality code
- Strict TypeScript
- Avoid unnecessary any types
- Reusable components
- Clear naming conventions
- Small, maintainable functions
- Centralized validation schemas
- Centralized financial calculations
- Consistent error handling
- Structured logging without sensitive information
- No duplicated business logic
- No unnecessary dependencies
- No dead code in completed features
- No suppression of genuine errors to pass checks
- No experimental production dependencies
- No unrelated repository modifications

Preserve existing user changes.

Do not perform destructive database resets on production.

Do not deploy live services or modify production data without
explicit authorization.

## 16. Phase Completion Report

After every phase provide:

# Phase X — Completion Report

## Status
Completed / Partial / Blocked

## Implemented
List completed functionality.

## Files Created
List important new files.

## Files Modified
List important modified files.

## Database Changes
List migrations, tables, policies and functions.

## Security Changes
Describe implemented protections.

## Test Results

| Check | Result |
|-------|--------|
| TypeScript | |
| ESLint | |
| Unit tests | |
| Integration tests | |
| E2E tests | |
| Production build | |

Mark unavailable or inapplicable tests accurately.

## Acceptance Criteria
List each criterion and its verification result.

## Remaining Issues
Identify unresolved problems.

## Manual Verification
Provide steps for owner testing.

## Next Phase
Describe the next implementation phase.

## Overall Progress
Report progress against verified requirements.

## 17. Interaction Protocol

When I say "START PHASE 0":
- Begin Phase 0 implementation.

When I say "NEXT":
- Read the latest progress.
- Verify the previous phase.
- Continue with the next incomplete phase.

When I say "CONTINUE":
- Resume the current incomplete phase.

When I say "AUDIT":
- Review the complete existing implementation against the plan.
- Identify missing requirements, defects and security issues.

When I say "FIX":
- Resolve identified defects and rerun affected tests.

When I say "STATUS":
- Report verified progress, blockers and remaining work.

When I say "FULL TEST":
- Execute all available applicable test suites.

When I say "PRODUCTION CHECK":
- Perform a complete production readiness assessment.
- Do not deploy automatically.

## 18. Initial Execution

First inspect the repository and development plan.

Prepare:

1. Repository assessment.
2. Technology compatibility report.
3. Missing prerequisites.
4. Complete phase checklist.
5. Requirements traceability register.
6. Initial progress tracker.
7. Risk and decision register.

Then implement Phase 0 only.

Complete all applicable Phase 0 verification checks.

Stop after the Phase 0 completion report and wait for my
instruction to continue to Phase 1.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
