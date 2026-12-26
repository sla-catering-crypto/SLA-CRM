# Decisions and Decision Gates

This register is authoritative for decisions recorded during implementation. Business decisions remain with owner G. Harsha; the engineering team records technical choices and must not infer business or tax policy.

## Recorded decisions

| ID | Decision | Owner | Date | Evidence | Verification |
|---|---|---|---|---|---|
| D-P0-01 | Use Next.js 16.5.3, React/React DOM 19.3.1, TypeScript strict mode, App Router, and pnpm 10.31.0. | Engineering | 26-12-2026 | Next.js official support and installation docs; package peer metadata checked via npm registry. | Frozen install, typecheck, lint, Carbon production build, and tests. |
| D-P0-02 | Target Node.js 24 LTS in CI and deployment configuration. | Engineering | 26-12-2026 | Node.js official release schedule lists 24.x as LTS; Next.js 16 requires Node 20.9+. | CI setup uses Node 24; local validation runtime recorded in progress. |
| D-P0-03 | Use Carbon React with Sass, Carbon Charts, decimal.js, React Hook Form, and Zod. Pin direct dependency versions and commit pnpm lockfile. | Engineering | 26-12-2026 | Carbon official package guidance and registry peer dependency metadata support React 19; Sass is a Carbon peer. | Frozen install and production build. |
| D-P0-04 | Use the two-day wedding scenario in the plan as a synthetic contract fixture; no customer or production data is allowed. | Engineering; business arithmetic specified by approved plan | 26-12-2026 | Development Plan 1.2, Sections 3 and 7. | Vitest verifies session bases, booking total, advance balance, and fixture shape. |
| D-P0-05 | No live deployment, production credentials, or production data changes are authorized by this phase. | Owner-approved plan | 26-12-2026 | Development Plan 1.2, Sections 1 and 6. | Repository contains placeholders only; no deployment steps run. |
| D-P0-06 | Use ESLint 10.17.0, supported by Next.js 16.5.3. Some bundled plugin packages still declare peer ranges ending at ESLint 9; Next.js documents this warning and confirms ESLint 10 compatibility from 16.4. | Engineering | 26-12-2026 | Official Next.js ESLint configuration documentation and ESLint version support policy. | Frozen install, lint and CI run. |
| D-P1-01 | Use Carbon's `cds--g10` and `cds--g100` root theme classes with `system`, `g10`, and `g100` stored preferences; initialize before hydration to avoid theme flash. | Engineering | 26-12-2026 | Phase 1 scope and Carbon theme API. | Browser theme persistence and system-preference E2E checks. |
| D-P1-02 | Keep safe draft persistence development-only with a fixed synthetic identity until Phase 2 provides an authenticated identity; persist only the six approved meal-session fields. | Engineering | 26-12-2026 | Phase 1 safe-draft restrictions. | Unit allowlist and expiry tests; E2E save, restore, sensitive-data exclusion and storage-denial checks. |
| D-P1-03 | Use the Next.js development server for Playwright because Phase 1 safe-draft testing is disabled in production builds. | Engineering | 26-12-2026 | Production draft isolation boundary. | Full Playwright E2E run passes against the dev server; optimized production build passes separately. |
| D-P1.10-01 | Separate desktop rail state from compact overlay drawer state at the 1056px breakpoint. Use Carbon SideNav's rail and overlay behavior, with content width driven by the navigation footprint. | Engineering | 26-12-2026 | Phase 1.10 responsive request and browser geometry review. | Chromium and Firefox viewport matrix, drawer interaction checks and screenshots. |
| D-P1.10-02 | Size summary tiles by available dashboard content width, with a desktop viewport gate for three columns. Verify both effective 200% reflow and real Chromium page zoom. | Engineering | 26-12-2026 | Phase 1.10 tile targets and responsive browser measurements. | Card bounding-box assertions, 2× DPR viewport checks and a disposable 200% browser-zoom profile. |
| D-P2-01 | Use only the existing Supabase Cloud project `rjjhcmoquthgzwxlmmlq`. Do not use Docker, local PostgreSQL, or another project. | Owner | 26-12-2026 | Approved Phase 2 architecture override. | Hosted SQL review and installation only after authorization. |
| D-P2-02 | Use `@supabase/ssr` and `@supabase/supabase-js` with publishable key, Next.js proxy cookie refresh, live user/profile checks, and TOTP AAL2 for workspace access. | Engineering | 26-12-2026 | Supabase SSR/MFA guidance and Phase 2 scope. | Local type/lint/build and pending hosted sign-in/RLS tests. |
| D-P2-03 | Use versioned SQL migrations plus a consolidated SQL Editor transaction because CLI authentication is unavailable in this workspace. Keep owner bootstrap separate and verify UUID/email against Auth. | Engineering | 26-12-2026 | Approved Cloud-only migration workflow. | SQL review and hosted history comparison pending. |
| D-P2-04 | Keep the Phase 5 bill bucket private and deny all object operations until upload validation and ownership policies exist. | Engineering | 26-12-2026 | Default-deny requirement. | Hosted Storage test pending. |
| D-P2-05 | Prepare AES-256-GCM encrypted `pg_dump` and independent bill-object export tooling; activate schedule, alerts and restore only after protected credentials and destination exist. | Engineering | 26-12-2026 | Phase 2 recovery scope and missing hosted backup access. | Restore drill and failure alert pending. |
| D-P2-06 | Update Vitest to patched stable 4.1.12 and include hosted integration tests in the runner; keep them gated until approved hosted installation. | Engineering | 26-12-2026 | High-severity dependency audit and test runner configuration review. | Audit has no known vulnerabilities; 7 unit tests pass and 5 hosted cases skip as intended. |
| D-P2-07 | Prepare a disabled daily GitHub Actions encrypted backup workflow with an issue alert; require owner approval for credentials, destination, 30-day artifact retention and activation. | Engineering | 26-12-2026 | Phase 2 backup requirement and no privileged credentials in the checkout. | Workflow, alert and isolated restore not yet run. |

## Open business decision gates

| Gate | Owner(s) | Required evidence / outcome | Required before |
|---|---|---|---|
| GST applicability, documents, price inclusivity, advances, discounts, transport, rounding, tax timing | G. Harsha and accountant | Current official guidance and accountant-confirmed written policy; record even if no tax applies. | Phase 3 financial posting |
| Selling price, billable plate counts, shared-charge allocation, completion, whole-function contracts and cancellation fees | G. Harsha | Confirmed written operational policy; keep affected posting disabled until confirmed. | Phase 3 |
| Outside Vanta fixed/per-plate pricing and staff treatment | G. Harsha | Confirmed pricing and wage policy. | Phase 4 |
| Month opening, opening funds, bill-photo formats and upload limits | G. Harsha | Confirmed operating policy and device test. | Phase 5 |
| PWA/push and multiple users on day one | G. Harsha | Owner launch choice in plan: installation/push are P8; extra accounts P9 unless moved earlier with tests. | Before launch |

## Unresolved / explicitly not inferred

- No tax rate, GST treatment, invoice obligation, or tax posting behavior is selected.
- The plan's proportional shared-cost allocation is proposed; confirmation remains required at the Phase 3 pricing gate.
- No opening cash/bank/UPI balances are available; available funds must not be shown until entered and reconciled.
- Hosted Auth settings, migration installation, private-object backup destination and retention remain operational Phase 2 decisions. Phase 2 must stay incomplete until verified.
