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
- Authentication, database, storage, and backup provider configuration belongs to Phase 2 and later.
