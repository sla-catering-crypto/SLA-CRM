# Phase 9 acceptance record

## Current status: IN_PROGRESS / hosted acceptance BLOCKED

The repository contains Phase 9 role/permission foundations, protected user-management routes, invitation acceptance code, role dashboard reads, explicit Staff identity links, SQL installation/verification scripts and unit tests. On 2026-12-27 the owner supplied SQL Editor output showing marker `20261227001800` present at `2026-12-27 11:19:50.996131+00`, expected Admin/Accountant SELECT policies alongside existing owner policies, and all 11 functions in the corrected owner-only financial RPC check with `anon_execute=false`, `authenticated_execute=true`, and `owner_check_present=true`. These are owner-supplied structural results, not an independent connection from this workspace. Runtime role, invitation, and full acceptance checks remain pending. No real invitation was sent.

| Acceptance | Local evidence | Status |
|---|---|---|
| Preserve existing Super Admin and add four role templates | Migration 018 keeps the existing profile UUID and seeds role permissions | PREPARED; SQL not hosted |
| Invitation creation and identity-bound acceptance | Server-only Supabase Admin client, one-hour reservation, inactive profile and acceptance RPC | IMPLEMENTED locally; missing server key and hosted email flow not tested |
| Public signup remains disabled | No sign-up route; Dashboard setting is external | NOT_VERIFIED in Dashboard |
| Live role/permission checks and explicit-deny order | SQL `has_permission`, permission RPCs, server helper and unit cases | IMPLEMENTED locally; hosted tests pending |
| Prevent last Super Admin removal and self-elevation | SQL rejects ordinary Super Admin role/status changes and owner-only overrides | PREPARED; SQL tests pending |
| User directory, invitations, edit, roles and activity routes | Carbon pages under `/settings/users`, `/settings/roles` and `/settings/activity-logs`; strict TypeScript and production build pass | IMPLEMENTED locally; hosted authorization and authenticated review pending |
| Admin dashboard | Scoped Admin events RPC returns non-financial event information | IMPLEMENTED locally; RLS/hosted verification pending |
| Accountant dashboard | Reuses finance dashboard with new RLS read grants; unavailable figures remain marked unavailable when an owner-only source is denied | PARTIAL; exact reports and privacy tests pending |
| Staff event isolation and own wage | Explicit worker link plus scoped Staff RPC; wage only by explicit override | IMPLEMENTED locally; synthetic Staff A/B test pending |
| Admin/Accountant mutations | Existing business RPCs remain owner/AAL2-only | BLOCKED; each supported operation needs a permission-specific database implementation |
| Hosted marker/policy/RPC diagnostic | Owner supplied marker 018, expected policy rows, and all 11 corrected financial RPC checks; anon execution is false and owner-check text is present | PARTIAL; no live role-session test or full invitation/acceptance verification |
| Staff identity/history preservation | Links are explicit and revocable without deleting assignment/wage history | IMPLEMENTED locally; hosted tests pending |
| Deactivation and session revocation | Live profile checks deny app and RLS requests; optional Auth ban blocks new sign-ins | PARTIAL; admin ban is not revocation of already-issued JWTs, cross-user session revocation unavailable through this app |
| Notifications for roles and delivery recheck | Existing Phase 8 notification tables remain owner-only | NOT_IMPLEMENTED for new roles |
| Responsive 320–1920px role-specific verification/screenshots | No Phase 9 screenshot run yet | NOT_VERIFIED |
| Full role, invitation, database and regression test matrix | Unit permission cases added; hosted identities do not exist | NOT_VERIFIED |

## Local quality results

| Check | Result |
|---|---|
| ESLint | Passed with `--max-warnings=0` |
| TypeScript | Passed with `tsc --noEmit` |
| Unit suite | 90 passed; 31 skipped (18 test files passed, 3 skipped) |
| Integration suite | 31 skipped; all require hosted role identities/configuration |
| Public E2E | 14 passed across Chromium and Firefox; authenticated role workflows are not covered |
| Production build | Passed with Next.js 16.5.3 |
| Migration SQL | Prepared locally; not executed against PostgreSQL or hosted Supabase |

## Local hosted setup sequence

1. Review `supabase/manual/preflight_phase9.sql` results. Confirm Phase 8 marker 017 and no Phase 9 partial objects.
2. Review `supabase/manual/install_phase9.sql`. Run once in the Supabase SQL Editor only after owner authorization and schema review.
3. Run `supabase/manual/verify_phase9.sql`. Stop if object shape, RLS, grants, or legacy owner RPC assertions do not match.
4. Configure Supabase Auth with public signup disabled, the callback URL allowlisted and invitation email expiry set to one hour.
5. Set `SUPABASE_SECRET_KEY` in the trusted server environment. The `.env.local` inventory currently does not include it.
6. Use synthetic controlled mailboxes and synthetic bookings/worker records to test each role and denial. Do not invite real users as tests.

## Remaining work before completion

- Review the complete Phase 9 verifier output, then test all new RPCs and RLS with separate controlled identities.
- Add permission-specific PostgreSQL writes and convert each authorized Server Action/route. Until then booking, payment, wages, finance writes, existing reports/downloads and settings remain owner-only.
- Add target-user session revocation with supported Auth semantics or keep the limitation and require Dashboard intervention for incident response.
- Integrate Phase 8 notification recipient checks and delivery-time authorization for Admin, Accountant and Staff.
- Complete real role dashboards and report/account privacy parity; add report/export/PDF scope checks.
- Run the requested 320, 360, 390, 768, 1024, 1366 and 1920px matrix in both Carbon themes, capture/review screenshots, then run synthetic invitation/role/RLS/security and Phase 1–8 regression tests.

Phase 9 must not be marked completed until the denied and allowed database/application tests pass for all four roles, invitation lifecycle works, and suspended profiles lose access. Phase 10 has not started.
