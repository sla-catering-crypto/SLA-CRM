# Application-wide responsive UI and form audit

Date: 29 December 2026. Status: **PARTIAL — authenticated page acceptance remains blocked**.

The user requested one application-wide repair combining the attached screenshot prompt and the mandatory form audit. This work repairs the existing implementation without advancing the business roadmap or deploying a service.

## Scope and evidence

The automated TypeScript inventory discovers 70 page patterns, including 63 protected patterns and 14 dynamic patterns, nine API route files, and 131 source files containing interactive surfaces. It records 1,131 interactive elements and counts 40 forms, 36 modal/dialog surfaces, 44 tables and 59 uploader-related declarations. The matrix lists 70 route-composition rows and 274 route-to-interactive-source links, with the detected control tags and counts for each file. These are source discovery counts, not proof that every runtime state has passed.

- [Route and component inventory](inventory.json)
- [Page / Form / Desktop / Tablet / Mobile / Functional / Status matrix](verification-matrix.md)
- [Component test mapping](component-coverage.json)
- [Screenshot evidence](../../docs/screenshots/ui-audit/README.md)

The local fixture harness renders actual application components using synthetic values. Protected components render inside the actual AppShell. Only the harness replaces navigation, server actions and the Supabase browser client; production code does not import the harness or bypass authentication. External requests from fixture tests are blocked. A synthetic successful response verifies UI response handling and cannot certify a database write.

## Root causes and implemented repairs

| Finding | Repair |
|---|---|
| Intrinsic grid widths and menu rows exceeded small viewports | Zero-minimum grid tracks, bounded controls and container-aware menu rows; one column on mobile and two menu fields per row where tablet space is constrained |
| Sidebar margin transition shifted fields during mobile reflow | Compact layout removes sidebar margins immediately; no compact body margin animation |
| Header brand and actions competed at 320px | Compact 48px header, visible brand, bounded search/notification/profile actions |
| Mobile navigation lacked five predictable destinations and usable sheets | Equal Home / Bookings / Create / Finance / More cells, 20px icons, touch targets, safe areas and Carbon action sheets |
| Firefox moved a sheet link between pointer-down and release | Prevent Carbon's extra focus-centering within destination links while retaining the modal focus trap outside the sheet |
| Drawer and action-sheet focus could remain captured | Close on outside click, Escape and destination selection; restore launcher focus and body interaction |
| Tables and user identities became difficult to read on narrow layouts | Container-aware record cards, readable role labels, wrapped email, profile details and primary/secondary actions; report and budget history tables use the shared component |
| Month/year and native filter fields lacked consistent grouping | Shared dashboard period component, aligned native filter pairs, responsive report filters and advanced-filter accordions with reset actions |
| Uncontrolled React action forms reset values after rejected submissions | PreservedForm prevents automatic reset; explicit reset controls remain available |
| Transport failures escaped action forms or left controls pending | Shared recoverable action-state wrapper, awaited transitions and local try/catch/finally handling; failed values stay in memory |
| Navigation protection cleared dirty state before a submission succeeded | Shared form safety clears a marker after a displayed success; navigation/unload warning retains failed submissions |
| Booking draft and confirmation actions allowed overlapping clicks | Shared in-flight guard and disabled submit/clear controls, preserving existing request keys and backend contracts |
| Financial/policy dialogs hid failed results or did not recover | Keep failed dialogs open, retain entered reasons/amounts and release pending state |
| Application spacing variables were missing at the document root, while Sass forwarding Carbon layout tokens failed in the Next dev server | Define Carbon v11's official spacing scale as root CSS custom properties. This keeps application layout on Carbon tokens without a transitive Carbon Sass import |
| File inputs, long file names and device controls overflowed | Preserve Carbon's visually hidden file inputs, wrap visible file controls/names and mobile action groups |
| Modal content and mobile keyboard competed for viewport space | Scrollable modal body, bounded height from VisualViewport, retained footer and hidden bottom navigation during keyboard contraction |

Shared styles use Carbon spacing, typography, tokens and components. No global horizontal-overflow clipping or reduced text size is used to conceal layout defects. Existing safe draft rules remain; private financial fields are not added to local storage.

## Dashboard activity warning

The completion-count request filtered `bookings.booking_status` without selecting the related bookings resource. PostgREST documents this as PGRST108: an embedded resource is not present in the select parameter. The query now selects `id,bookings!inner(id)` while preserving its count-only HEAD request and status filters.

A functional query-construction test uses the real Supabase client with a local fetch double to assert the embedded select, booking status filter, HEAD method and returned count. No hosted SQL or RLS changes are required.

Other activity requests now have independent failure attribution and safe request/code logging. A failed activity section remains visibly unavailable; another successful section can still show its own data. Hosted clearance of the owner's warning remains unverified.

Reference: [PostgREST error reference](https://docs.postgrest.org/en/stable/references/errors.html), [resource embedding](https://docs.postgrest.org/en/stable/references/api/resource_embedding.html).

## Browser coverage

Layout cases exercise 63 component states at 320, 360, 375, 390, 412, 480, 768, 1024, 1366 and 1920px in Gray 10 and Gray 100 on Chromium and Firefox. The final run passed 238/238 tests. Checks include document overflow, input bounds, accessible labels, modal bounds and browser runtime errors. Advanced filters are opened before measuring. Screenshots wait for layout transitions and return to the document top.

Interaction cases cover mobile shell/drawer/sheets, rejected navigation, emulated keyboard contraction, customer forms, booking draft variants and dynamic sessions/menus, staff rows and wage/payment dialogs, expenses, allocations, suppliers, owner movements, transfers, reconciliation, period controls, budget editing, business policy/settings, invitations, profiles, permissions, notification preferences, sessions, cash/bank/UPI editors, bill selection and document errors. GET filters are checked separately. Every synthetic success is labeled as such.

The regular E2E route audit visits every discovered page pattern anonymously, in both themes and all ten widths. An anonymous redirect verifies the guard and public fallback only. The final E2E run passed 158 tests and skipped six owner-only tests that require saved, MFA-complete state. Two older write-oriented suites additionally require the explicit isolated-environment flag and are excluded otherwise.

## Quality gates

Final command results are recorded in [validation.json](validation.json). Earlier failures are not counted as passes: the audit detected real overflows, a Firefox sheet interaction failure, a missing root spacing token, an artifact-directory collision between concurrent Playwright configurations and transient layout measurements during sidebar animation. The fixes were followed by the complete component and public E2E reruns.

## Security, database and financial behavior

No migration, hosted configuration, production record, posting gate, RLS policy, authentication permission or deployment is changed by this UI audit. The dashboard request still runs through the existing authorized Supabase client. Authoritative financial calculations, NUMERIC amounts, transactions, reversals and idempotency contracts are preserved. No dependencies are installed for the fixture harness.

## Explicitly unverified

Every protected route is listed as AUTH_BLOCKED in the matrix. This includes full authenticated dashboard, customer and booking detail/edit, Outside Vanta, finance, supplier, wage, account, expense, budget, quotation/document, report, notification, user, role and settings pages. The absence of `tests/e2e/.auth/owner.json` prevents actual owner rendering here. When offered local owner-session setup, the user explicitly chose to continue with public pages and isolated component checks. No sign-in browser was opened.

The following cannot be certified by synthetic component tests:

- Authenticated full-page composition, live queries and representative empty/error/populated records.
- Real sign-in, recovery, invitation, password change and MFA success; multiple-role isolation and session revocation.
- Real financial submissions and their success/error/duplicate/concurrency behavior against an authorized isolated database context.
- Private upload, replacement, preview and download success; payment proof and UPI QR storage integration.
- Actual acceptance approval/activation, push delivery, document issuance/download and report export success.
- All conditional editor states, populated staff identity links, record-specific user actions and server-rendered mutation forms that require suitable authorized records.
- Physical mobile keyboards, real safe areas, installed PWA standalone use, screen-reader testing and full WCAG acceptance.

No protected page is marked complete based on its anonymous redirect or component fixture. Full task completion requires the remaining authenticated verification; current status remains PARTIAL.

## Reproduction and owner continuation

1. Run `npm run audit:ui:inventory` to refresh discovery.
2. Run `npm run test:ui` for the isolated component/browser matrix. Generated bundles, browser artifacts and all screenshots stay under ignored `.ui-audit/`; representative synthetic evidence is copied into the documentation folder.
3. Run `node scripts/report-ui-audit.mjs` to refresh the evidence matrix from the latest complete JSON browser results.
4. Run lint, typecheck, test, test:integration, test:e2e and build. Hosted integration skips are not integration passes.
5. With an authorized isolated environment, run `npm run test:e2e:owner:setup`; the owner completes sign-in/MFA in the local browser. Never commit the saved state. Set `SLA_E2E_ISOLATED=1` only for an environment authorized for the older write-oriented suites.
6. Supply representative synthetic record IDs in that isolated context, verify every AUTH_BLOCKED row and conditional form, and rerun failures before changing page status. Review actual protected screenshots and submissions before final acceptance.
