# SLA_CRM | Development plan and Codex runbook

Sri Lakshmi Ammavari Catering Services · G. Harsha · 25 December 2026 · Planning revision 1.2

**Release goal** — Harsha can record a booking on a phone, see what is due, assign daily workers, photograph a shop bill and reconcile the month without entering a cost twice. Keep the existing public website independent. This plan authorizes no production changes.

## 1. Release decisions

**First live release · P0–P6** — One owner, three forms, one booking per function. Launch after a tested restore, access checks and owner approval. Focus on recording work and collecting money from a phone.

| ID | Status | Scope |
|---|---|---|
| R01 | Required | Customer catering and Outside Vanta, repeat customers, multiple meal sessions, daily wages, advances, refunds, balances, shop costs, private bill photos, monthly summary |
| R02 | Required | Carbon, Supabase, owner login, protected financial writes, audit, recovery, local draft protection and overdue completion reminders |
| R03 | P7 | Calendar, documents, reports, exports and sharing |
| R04 | P8 | Installable PWA, Web Push, configurable reminders, budgets and budget alerts |
| R05 | P9 | Super Admin profile creation for additional users, four roles, invitations and permissions. First release reserves the owner as sole Super Admin. |
| R06 | P10 | Formal monthly closing, advanced allocations, quote history, office uploads, extended recovery and reporting |
| R07 | Future | Automated WhatsApp, offline financial writes, inventory, OCR, GPS, native mobile apps, customer portal and full accounting |

**Launch choice for Harsha** — P6 supports a single owner in a mobile browser with an in-app overdue queue. Confirm before launch that installation and push alerts can wait for P8 and additional logins for P9. If any are essential on day one, schedule those tasks and their tests before go-live. Do not share the owner login.

### Decision gates

- **P0** — Record decisions in docs/decisions.md with owner, date, evidence and tests. Use synthetic data until live release approval.
- **Before P3** — Establish GST applicability, document obligations, inclusive or exclusive price entry, treatment of advances, discounts, transport, rounding and tax timing with current official guidance and the owner's accountant. Capture the outcome even when no tax applies. No inferred tax rate. If required, move compliant documents and adjustments into the first release and re-estimate before launch. Leave unresolved posting rules disabled.
- **Before P3** — Confirm selling price, billable counts, shared-charge allocation and completion policy. Proposed basis is per-session pricing and service date. Confirm fixed whole-function contracts and cancellation fees separately.
- **Before P4** — Confirm Outside Vanta fixed or per-plate pricing. Treat wages as costs. Add wages plus a service fee only on request.
- **Before P5** — Confirm the first of each month opens a new view in IST and preserves all dues. Record opening funds before showing cash balances. Confirm bill photo formats and size limits.

### How to read this plan

Sections 2–5 describe the complete product. Section 6 controls what ships in each phase. In the first release use a searchable upcoming list, simple details, month selector and completion queue. Hide all deferred actions. The original full-build estimate is superseded.

## 2. Screens and daily work

Desktop Carbon UI Shell with Dashboard, Customers, Outside Vanta, Calendar, Finance, Reports, Notifications and Settings. On phones use a collapsible menu and prominent quick actions. Hide unauthorized navigation and enforce the same restrictions on every request.

| Screen | Layout from top to bottom |
|---|---|
| Dashboard | Month selector → new booking / Vanta / expense / payment → today's work and overdue amounts → financial tiles → income and expense chart → recent activity |
| Customers | Search name, mobile or ID → filter by date, status or dues → customer and booking list → booking history and details |
| Booking | Contact and venue → date, time, menu and count → pricing → staff and expenses → payment summary → save draft or confirm |
| Outside Vanta | Same contact and timing controls → pricing mode → add/remove staff → wages and dues → customer totals |
| Finance | Month selector → budget and actual → shop bills, payments, supplier dues, cash movements → add expense or settle |
| Calendar | Day, week and month → filter by type → open event → see overlap and assigned staff |
| Reports | Period and event filters → event contribution, monthly results, outstanding balances and cash reconciliation → export |
| Settings | My profile, business identity, users, permissions, sessions, appearance, reminders, audit, recovery and backup status |

### Form A — Customer catering

**One booking, many sessions.** A single meal uses one default row. Add rows for breakfast, lunch, dinner or other services across dates. Each row owns its time range, venue override, menu, expected/served/billable plates, pricing mode, rate or fixed fee, status and completion timestamp. The booking owns the customer, default venue, shared charges, discount and all receipts. A repeated meal name is allowed. Show session subtotals and one balance. Check overlaps by time range, including overnight sessions. Rescheduling preserves session IDs and payments.

Generate a unique customer code and a separate booking code. Link a customer by ID (name and mobile on the customer). Keep default service address, optional location link, shared vehicle charge, discount and notes on the booking. Derive totals from sessions and payments from the ledger. Record actual plates on the corresponding session at completion. Derive calendar ranges from sessions. Store a snapshot of the venue and agreed terms on each event. Searching a normalized mobile shows possible matches. Allow shared family numbers without merging people automatically.

A draft may be incomplete. Confirmation requires a customer, reachable mobile, default venue and at least one session. Each session needs valid timing, agreed pricing and either menu rows or a pending-menu flag. Warn on overlapping confirmed events and duplicate staff assignments. Allow multiple events after acknowledgement. Show the reason for a price change after confirmation. Offer call, Maps, WhatsApp preview, quote, receipt and payment history. Additional collections use a short payment dialog.

### Form B — Outside Vanta

Reuse Form A contact and scheduling. Record whether the client supplies ingredients, cooking location and any agreed extra charges. Use each session’s fixed fee or its plate rate and count under the proposed pricing policy. A single worker-day charge can cover several sessions without copying the salary. Each daily staff row has name, work date, agreed salary, optional phone, amount paid, outstanding and derived status. Adding a worker never creates a login. Offer the same subform on regular events. Staff cost is visible to authorized users only. Removing a settled worker requires a correction with a reason.

### Form C — Finance

Generate expense ID. Capture purchase date, shop or payee, optional bill reference, category, item rows, total, optional allocation to one or more events, due date, amount paid, method, notes and multiple bill attachments. Support camera capture, preview, retry and replace with history. A missing attachment must be visible. Permit a cash expense without a bill when a reason is supplied. Warn on matching shop, bill number, date or amount. Do not silently discard duplicates.

Proposed upload policy — accept common image, PDF, CSV, XLSX and DOCX files after validation. Start with 10 MB per file and five files per expense. For other formats provide a conversion message or reviewed extension request. Downloads only for office documents. Block executables, macros and unsafe active content. Confirm phone image formats on the owner's device.

Categories include groceries, vegetables, meat, oil, fuel, transport, wages, equipment, maintenance, marketing and miscellaneous. Flag durable asset purchases for separate review. Maintain shop suggestions and supplier balance without a separate mandatory supplier form.

## 3. Financial specification

Use PostgreSQL NUMERIC(16,2) for INR, decimal strings across APIs and exact decimal calculations on the server. Round line amounts to paise using one documented rounding rule. Display Indian digit grouping. Store timestamps in UTC, business dates as local dates. Use half-open month intervals in Asia/Kolkata. Never reset tables at month boundaries.

| Metric | Rule |
|---|---|
| Base | Per session, billable plates × customer rate, or agreed fixed fee, never both |
| Agreed total | Sum of active session bases + shared vehicle charge + approved extras − discount + any exclusive tax. Inclusive tax stays inside entered prices. Reject negative totals. |
| Net collected | Posted receipts including advances − refunds, after reversals |
| Outstanding | Positive part of current collectible charge − net collected. Report the opposite difference as customer credit or refund due. |
| Earned revenue | Recognize completed sessions on their service dates, excluding tax collected. Include their allocated share of common charges and discounts. Future advances stay unearned. Separately show approved retained cancellation fees on settlement date. |
| Event contribution | Earned event revenue − direct costs allocated to that event, including unpaid wages and supplier charges |
| Contribution margin | 100 × contribution / earned event revenue. Show unavailable for zero revenue. |
| Supplier or staff due | Posted cost less net settlements. Partial payments reduce the liability once. |
| Monthly operating result | Earned revenue less matched direct costs and period overhead. Flag missing costs and unresolved allocations as provisional. |
| Budget remaining | Monthly plan less eligible costs incurred that month. Show payments separately. An unset budget is different from zero. |
| Closing funds | Opening funds + actual inflows − actual outflows by account. Internal transfers net to zero across accounts. |

**Cost month policy for internal reports (P5)**

- Record purchase date, service date and settlement date separately. Purchasing and incurred-cost budgets use purchase or wage work date. Cash uses actual settlement date. General overhead follows its incurred date.
- A direct expense, including wages, follows its completed session’s service date for the operating result. Until completion show it as pending matching. Late completion updates the original service month. Treat unrecoverable cancelled-session costs as losses on cancellation, with any later supplier credits linked explicitly.
- Split booking-wide costs over the sessions served using the shared travel rule below. Worker-day wages cover only linked sessions worked that day. Store one cost and its allocation rows. Sum allocations, never allocations plus the source cost. Freeze completed shares and audit subsequent corrections. Flag unassigned costs and keep results provisional.
- P5 supports one booking per bill with session allocations. Manual splitting across unrelated bookings follows in P10.

**Owner cash (P5)** — Add “Owner added” and “Owner withdrew” to the Finance movement dialog. Require a positive amount, account, transaction date, actor and unique request key. Record an optional note. Increase or decrease funds once, exclude both from sales, operating costs, budget spend and profit. Show both separately in reconciliation. Opening funds represent balances before the first recorded movement. Correct mistakes by linked reversals.

For shared amounts use a proposed proportional allocation by agreed session base, with the last eligible row absorbing paise differences. Require explicit allocation if all bases are zero or a whole-function price is used. Store snapshots of inputs, taxable value, inclusive/exclusive mode, applied rate and components, rounding, total and rule version per session. Whole-function fixed fees replace line pricing and are allocated once. Preserve posted lines on later changes. Require an audited adjustment for a revised completed line. Cancellation removes only unearned cancelled charges and triggers a review of shared charges, retained fees and any refund. Never split an advance across bookings.

Session states are scheduled, completed or cancelled. Derive the parent state as in progress after some completions, completed once every row is terminal with at least one completion, or cancelled if all rows are cancelled. Prompt for overdue scheduled rows on confirmed or in-progress bookings. Never mark complete automatically. Late confirmation updates the service month with an audit entry, subject to closed-period controls.

Keep booking status (draft, confirmed, in progress, completed, cancelled) independent from payment status (unpaid, partial, paid, credit/refund due). A quote is a versioned snapshot. A completed event can still have a balance. A cancelled event retains its costs and settlement trail. Exclude cancelled bookings from upcoming reminders.

Every advance creates one receipt in the same transaction as the booking. Each staff assignment creates one linked wage cost and at most one active cost per assignment. Wage payments settle that cost. A shop bill is recorded once even when split. Never sum a bill header and its allocations together. Separate business spending from owner contributions, drawings, personal expenses, asset purchases and loan principal. Show interest separately if recorded. No personal budgeting module. Display available funds only after opening balances are entered and reconciled.

On the first of the month show the new period and generate a prior-month review. Carry unpaid balances and closing funds forward through queries. Reconcile cash, bank and UPI against real accounts, avoiding duplicate UPI and bank entries. Review missing receipts, unpaid wages, unallocated bills and credits. Allow the owner to close the period. Require audited reopening or a linked adjustment to correct a closed period. Export management summaries for accountant review.

## 4. Application and data architecture

One Next.js application. Use a patched stable 16.x release, compatible React 19, supported Node LTS, strict TypeScript, ESLint, pnpm lockfile, Carbon v11 via @carbon/react, Carbon icons, charts, Sass tokens and IBM Plex Sans. Use React Hook Form, Zod and a decimal library. Check peer dependencies with a production build before locking. Use Supabase Auth, Postgres, private Storage, Cron and an Edge Function for delivery. No separate application server.

Repository layout — src/app for public login and protected routes, src/features for domain components, src/lib/server for access and database clients, src/lib/money for pure calculations, supabase/migrations for schema and policies, supabase/functions for scheduled deliveries, tests for fixtures and browser tests, docs for decisions and runbooks. Keep generated database types in source control.

Use Server Components for authorized reads, client components for forms and interactive Carbon widgets, Server Actions for mutations and route handlers for downloads, auth callbacks and subscriptions. Validate inputs server-side. Enforce permissions near the data. Use atomic Postgres functions for multi-row financial writes. Use an idempotency key, request fingerprint, version check and transaction locks for competing submissions. A retry returns the original result. A changed payload under the same key is rejected.

### Relational design

All business records use UUID primary keys and server-generated human codes where displayed. Add created time, actor and revision to mutable records. Index foreign keys, normalized mobile, event start, business date, due date and status. Restrict deletion of referenced records.

| Tables | Relationships and constraints |
|---|---|
| profiles, role_permissions, user_permissions | One profile per auth user. Active flag and role. Explicit denials override grants. No client self-promotion. |
| customers, bookings | One customer to many bookings. Type regular or vanta. Store default venue, shared charges, customer terms, status and revision. |
| booking_sessions | Booking 1:N sessions. Store times, venue, pricing mode, rates, counts, charge and tax snapshots, status and revision. Require at least one session on confirmation. |
| booking_menu_items, booking_staff, quote_versions | Menus belong to sessions. Worker-days belong to bookings with optional session links. Unique quote revision. Optional link from worker to an authorized staff profile only when needed. |
| suppliers, expenses, expense_items | Supplier optional. Cost source is manual or staff. Unique staff source. Items must reconcile with the bill. |
| expense_allocations, expense_attachments | Each allocation links an expense to a booking and a session belonging to that booking, with amount, basis and matching status. Validate summed allocations. Private object key, type, checksum and upload state for each file. |
| accounts, money_movements | One row per receipt, refund, settlement, owner movement, opening or transfer leg. Reference booking or expense as appropriate. Unique request ID, paired transfers and linked reversals. |
| monthly_budgets, period_closures | Unique month and scope. Store approval, reconciled values and reopening reason. |
| notifications, push_subscriptions, delivery_jobs | Per user and device. Unique delivery key by event revision, recipient and reminder time. |
| business_settings, audit_logs, mutation_requests | Owner preferences, append-only change records and retry protection. Avoid secrets and full sensitive payloads in logs. |

### Interface contracts

| Operation | Inputs → result |
|---|---|
| inviteProfile / updateAccess | Email, name, role, permissions, active flag → invite or updated profile with audit entry |
| saveBooking / changeStatus | customerId, bookingId (new or existing), type, defaultVenue, sharedCharges, discount, notes, sessions[], staff[], optional advance, revision, requestId → booking ID, stable session IDs, totals, balance and warnings |
| saveExpense / attachBill | Payee, items, date, allocations, optional settlement, file metadata → cost ID, dues and attachment state |
| postMovement / reverseMovement | Account, source, amount, method, date, reason or original ID → receipt and revised balance |
| getCalendar / getSummary | Authorized date range and filters → scoped events or totals with completeness flags |
| closeMonth / reopenMonth | Month, reconciliation, owner confirmation and reason → revisioned close record |
| exportReport / downloadBill | Scope, filters or attachment ID → authorized private stream or short-lived link |
| subscribeDevice / markRead | Device subscription or notification ID → user-scoped status |

Each saveBooking session carries id or client key, startsAt, endsAt, venueOverride, mealType, menu[], menuPending, expectedPlates, billablePlates, servedPlates, pricingMode and either rate or fixedFee. Reject booking-level copies of session fields. Validate session ownership, reject duplicate keys and never interpret a missing existing session as a cancellation. Change session status explicitly using bookingId, sessionId, action, revision, reason and requestId. Save the booking and its children atomically.

Return field errors for invalid inputs, permission errors for unauthorized actions and a conflict response for stale edits. Do not expose database internals. Generate PDF booking summaries, quotes and receipts from approved customer fields only. Export CSV and XLSX with spreadsheet formula injection protection. WhatsApp opens a user-reviewed draft. Never send automatically.

## 5. Access, mobile experience and notifications

| Proposed role | Allowed | Restricted |
|---|---|---|
| Super Admin | All operations, invitations, permissions, corrections, closing, recovery and audit | Cannot deactivate the last active owner or erase posted history |
| Admin | Customers, bookings, calendar, assigned operational wages, receipt entry and bill upload | No owner movements, consolidated profit, user management or corrections |
| Accountant | Financial records, settlements, reports, exports and minimum relevant booking details | No profile creation or role changes |
| Staff | Own assigned event time, venue and approved instructions | No customer directory, other wages or finance |

Start with a one-time owner bootstrap via trusted administration. Disable public signups. Use invite acceptance, email verification, password recovery, MFA for owner, session listing and revocation. Require a fresh owner authorization for sensitive actions. Deactivation must block access even with an existing session. Never rely on hidden buttons. Test direct database, storage and server calls with each role. Use RLS on exposed tables, restricted views for sensitive columns, private buckets and short-lived links. Keep elevated keys server-only and limited to privileged operations. Rate-limit invitations and login attempts. Audit profile changes and financial actions. Provide recycle and restore for eligible unposted drafts only.

Carbon Gray 10 and Gray 100 themes, 2x Grid, tokenized spacing, standard input labels, inline error summary, date/time pickers, file uploader, searchable paginated tables, compact mobile cards, skeletons, empty states, destructive-action confirmation and keyboard focus restoration. Use the supplied official SLA logo without substituting devotional imagery. Test 360 px mobile, tablet and desktop in both themes. Charts need a text summary and table alternative.

PWA includes HTTPS, manifest, icons, install help, standalone mode, update prompt, connectivity banner and offline fallback. Cache public static assets only. Never cache private pages, financial data, bills or tokens in the service worker. Before P6, autosave only an opt-in allowlist of non-sensitive structured fields (meal type, date, time, count) to IndexedDB on trusted devices. Exclude names, mobile, venue, free text, prices, payments, staff and bills. Scope by account and draft ID, expire after 24 hours, purge on logout, discard or successful save. Restore only after the same user authenticates. Show what remains unsaved, storage failures and stale revisions. Test tab closure and offline edits. Reopening the app may require connectivity until P8. No offline payment queue. Clear local state on logout.

Proposed reminders in IST — three days before, one day before, event day at 06:00 or earlier for early events, overdue customer and staff balances after completion, supplier due date, monthly review on the 1st, budget thresholds at 80% and 100%, new profile and backup failure. Configurable in-app and opt-in Web Push. Keep lock-screen text generic. Suppress stale jobs after rescheduling, cancellation or payment. Retry with limits, log failures and retain in-app notices when push is unavailable. Monitor missed backup jobs independently.

## 6. Delivery sequence and ready-to-use Codex prompts

**How to start** — Place this plan under docs. Give Codex the common instructions and P0 prompt. Work sequentially to P6. After launch, prioritize P7–P10 against actual use. Maintain separate staging and production services.

**Common instructions to prepend to each prompt**

> Read this plan and repository instructions. Inspect the working tree and preserve existing work. Implement only the requested phase. Check dependencies, record assumptions in docs/decisions.md, and leave unresolved rules disabled. Use synthetic data, no production credentials and no live deployment. Add migrations, tests and rollback notes where relevant. Run applicable lint, type checks, unit tests, database policy tests, Playwright and production build. Report changed files, commands, results, untested areas, blockers and the next phase. Do not claim a phase passed without evidence.

### P0 · Scope and compatibility | 3–5 h

> Inspect the repo. Set up pnpm, Next.js App Router, strict TypeScript, Carbon, Sass, lint, tests and CI. Record the decision gates. Create a two-day fixture and a booking-to-session schema diagram before implementing forms.

Pass when a clean install, Carbon production build and tests pass and the decisions have owners.

### P1 · Mobile shell and drafts | 5–8 h

> Build both Carbon themes, mobile navigation, booking session rows and draft recovery with synthetic data. Hide deferred screens. Show draft status and a warning for unsaved sensitive fields.

Pass at 360 px and desktop with keyboard navigation. Close a tab offline, reopen after reconnect and recover only allowed fields. Test expiry, denied storage and logout.

### P2 · Owner and recovery | 7–11 h

> Bootstrap a single Super Admin, disable signup, enforce MFA, session checks, default-deny RLS and private Storage. Add audit and idempotency foundations. Set up independent encrypted database and object backups and failure monitoring. Extend policies with every migration.

Pass when anonymous and non-owner test users cannot access records or files, and owner recovery and a sample restore work.

### P3 · Multi-session booking and payments | 20–28 h

> Resolve tax and pricing gates first. Add customers, bookings, booking_sessions, menu rows, movements and accounts. Implement regular bookings, booking-level receipts and refunds, session completion, rescheduling, cancellations and audited corrections. Save atomically. Show past-due session banners on opening and refreshing the dashboard.

Pass the wedding, duplicate-save, cross-month and completion tests in section 7. Reject conflicting updates. Test approved tax examples before enabling applicable pricing.

### P4 · Outside Vanta and wages | 6–10 h

> Reuse session controls for Vanta. Add daily staff rows, expenses, a unique wage source and partial settlements. Keep staff assignment separate from login creation.

Pass the wage fixture and a worker covering two meals with one salary. A second settlement cannot overpay.

### P5 · Cash reconciliation, bill photos and monthly summary | 12–18 h

> Add shop, item rows, expense links, supplier dues, cash or bank movements and private mobile bill photos. Start with validated JPEG, PNG and PDF. Implement owner additions and withdrawals, session-specific costs and automatic booking-wide allocations. Flag bills spanning unrelated bookings for later allocation. Show receipts, refunds, earned revenue, incurred costs, disbursements, outstanding customer and wage balances and provisional contribution in IST.

Pass owner movement, cross-month matching, month-boundary and cash tests. Verify upload retry, denied access and no duplicate expense. Identify unallocated costs and incomplete sessions on reports.

### P6 · First live launch | 8–12 h

> Run only P1–P6 tests. Perform a clean restore of database and bill files, verify counts and hashes, test backup failure notification, role isolation, retries, stale edits and correction history. Rehearse the section 8 checklist in staging. Obtain owner approval before deployment.

Pass when Harsha can enter a multi-meal booking, collect an advance, pay wages, attach a photo, complete a session and reconcile the month from a phone. Require resolved tax obligations, tested recovery and no critical financial or access failures. Start with one live booking and compare with manual records before expanding.

### P7 · Calendar and documents | 8–14 h

> Build day/week/month views from sessions. Add PDF summaries, quotes and receipts, WhatsApp preview, Maps, CSV export and event reports. Move mandatory documents earlier if required.

Pass when each meal appears separately, all open the same booking, and no customer export reveals internal costs.

### P8 · PWA, budgets and notifications | 12–18 h

> Add manifest, static-only offline fallback, updates, opt-in push, scheduled jobs, budget thresholds and delivery deduplication. Extend the existing overdue queue to push. Revalidate session status before delivery.

Pass budget fixture, rescheduling, push denial, installation and logout cache checks. Ensure cancelled or completed sessions have no stale alerts.

### P9 · Additional accounts | 10–16 h

> Implement Super Admin invitations, role matrix, scoped permissions, deactivation, audit and last-owner protection. Review all storage, export, report and direct database policies.

Pass when all allowed and denied actions are tested for each approved role, including existing sessions after deactivation.

### P10 · Advanced finance and administration | 14–24 h

> Add multi-booking allocations, versioned quotes, period closing and reopening, office file validation, XLSX export, draft recovery bin, extended reports and owner movement analytics. Repeat full regression and recovery testing.

Pass the split bill fixture, locked-period correction, export safety and restore tests. Run all fixtures before releasing.

## 7. Acceptance fixtures

**Test ownership** — P3 covers regular pricing, receipts and wedding arithmetic. P4 covers wages. P5 covers complete cost, cash and month examples. P6 repeats these with access and retry tests. Budget delivery belongs to P8. Multi-event splitting belongs to P10. P6 must not require deferred features.

All values below are synthetic and assume no tax for arithmetic testing only. Use isolated scenarios unless indicated.

| Scenario | Expected result |
|---|---|
| Two-day wedding, day one breakfast 100 × ₹100 and lunch 200 × ₹200, day two dinner 150 × ₹300. Shared travel ₹1,900. One ₹30,000 advance. | Base ₹95,000, total ₹96,900, due ₹66,900. Day one earned ₹51,000 including ₹1,000 travel. Day two earned ₹45,900. One receipt throughout. |
| Day two dinner ends while still scheduled | One overdue entry even on refresh. Revenue stays ₹51,000 until completion. Completion clears reminder and records ₹45,900 once. |
| Same wedding, cancel dinner before service, retain full travel by agreement, no fee | Revised total ₹51,900, due ₹21,900. Preserve day one snapshot and post ₹900 travel adjustment with reason. |
| 500 plates at ₹200 plus ₹5,000 transport, ₹25,000 advance | Total ₹1,05,000, balance ₹80,000, earned revenue zero before completion |
| Complete the same event and receive another ₹65,000, with ₹60,000 direct costs | Collected ₹90,000, due ₹15,000, contribution ₹45,000, margin 42.86% |
| ₹15,000 Vanta fee with wages ₹1,500, ₹1,200 and ₹800, only first paid | Wage cost ₹3,500, outstanding ₹2,000, contribution before other costs ₹11,500 |
| P5 owner cash test with ₹20,000 opening, ₹5,000 added and ₹1,500 withdrawn | Closing ₹23,500. Revenue, expenses and profit remain zero. Retry withdrawal with same key and confirm unchanged closing. |
| P5 vegetables bought and paid 31 Dec for a completed 1 Jan lunch, ₹3,000 | December cash −₹3,000, December operating cost ₹0, January operating cost ₹3,000, January cash effect ₹0. |
| P5 shared ₹1,001 cost for completed 31 Dec and 1 Jan meals with bases ₹10,000 and ₹20,000 | December ₹333.67 and January ₹667.33. Combined cost ₹1,001. One payment only. |
| ₹6,000 shop purchase split ₹4,000 and ₹2,000, payment ₹2,500 | Expense ₹6,000 once, supplier due ₹3,500, cash out ₹2,500 |
| Cancel with ₹10,000 collected and approved retained charge ₹2,000 | Refund due ₹8,000, zero due after refund, original receipt retained |
| December advance for January event | December cash increases, January completion earns revenue, advance counted once |
| 31 Dec 18:29 UTC and 18:30 UTC | First movement is December IST, second is January IST |
| ₹20,000 budget, spend ₹16,000 then ₹4,000 | One alert per threshold, ₹0 remaining, no repeated alert on refresh |
| ₹20,000 opening, ₹1,50,000 receipts, ₹1,00,000 payments | Closing ₹70,000. An internal account transfer leaves this unchanged. |
| Unauthorized access, altered form totals, double-click, stale browser edit | Denial, server recomputation, single posting and conflict response respectively |

## 8. Budget, release and operations

Revised planning estimates for one developer including tests. P0–P6 total 61–92 hours. P7–P10 add 44–72 hours. Full scope 105–164 hours. At 20 hours per week plus 15% contingency, allow about 4–6 weeks for first use. Cost equals actual hours times the agreed rate. Mandatory tax integration, external review, device issues and provider setup delays may extend these estimates. These figures replace the earlier schedule and are not measured delivery times.

Local development assumes existing equipment and tools. Managed production scenario for one deploying seat and one Supabase project uses Vercel Pro at US$20/month plus Supabase Pro starting at US$25/month. Base US$45/month before taxes, exchange rates, additional usage, email, backup storage, file scanning, extra projects and monitoring. Use actual billing exchange rates for INR. Check whether the existing Vercel team already covers the platform fee. Set spend alerts before launch. Compare a managed deployment with self-hosted Next.js on an existing maintained server if recurring costs are too high. Self-hosting adds patching, uptime and recovery duties.

**Go-live checklist**

- Keep preview deployments isolated from production. Restrict redirect URLs. Store secret keys only in the deployment secret manager. Disable unnecessary public access.
- Apply migrations to a clean database and a copy of the prior schema. Take a verified pre-release backup. Prefer additive migrations compatible with the previous app release.
- Create the owner securely, confirm MFA recovery, approved roles, business details, notification settings and opening balances. Import only verified unpaid balances and existing bookings with source references.
- Pilot one regular and one Outside Vanta scenario. Compare results with manual records before relying on the dashboard. Agree a retention schedule and review any invoice or tax requirements.
- On a material discrepancy, stop affected writes, preserve new transactions and logs, revert to a compatible build and reconcile before reopening. Restore backups in isolation before replacing live data.
- Before P10, use a manual month-end review instead of a formal lock. Daily check failed jobs and backup freshness. Weekly review overdue balances, unallocated bills and failed uploads. Monthly reconcile and close accounts, review access, export records and check hosting costs. Rehearse recovery quarterly.

### Reference links for implementation

- [Next.js support policy](https://nextjs.org/support-policy)
- [Carbon React components](https://github.com/carbon-design-system/carbon/tree/main/packages/react)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase backup scope](https://supabase.com/docs/guides/platform/backups)
- [Supabase pricing](https://supabase.com/pricing)
- [Vercel Pro](https://vercel.com/docs/plans/pro-plan)
