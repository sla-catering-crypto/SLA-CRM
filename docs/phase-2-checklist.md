# Phase 2 implementation checklist

Status: IN_PROGRESS. Supabase Cloud only; no Docker or local PostgreSQL.

| Task | State | Evidence / remaining check |
|---|---|---|
| Read plan, prior results, repository and Next.js local guides | VERIFIED | Plan P2 and prior Phase 1.10 state reviewed. |
| Pin official SSR/JS packages and local public environment | VERIFIED | Packages and placeholder-only `.env.example` are present. `.env.local` targets the approved project; a read-only Auth settings request using its publishable key returns HTTP 200. |
| Prepare ten timestamped migrations and consolidated SQL | IMPLEMENTED | `supabase/migrations/`, `supabase/install_phase2.sql`. |
| Review hosted objects and migration history | BLOCKED | User reports installer ran and tables were created, but migration versions and existing hosted objects still need read-only verification. |
| Configure Auth signup, TOTP, recovery mail, redirects and rate limits | BLOCKED | Read-only Auth settings reports `disable_signup=false`; public signup must be disabled in Dashboard. TOTP, recovery mail, redirects and rate limits still need Dashboard verification. |
| Create verified initial Auth user and single owner profile | BLOCKED | Owner supplied a Dashboard Auth UUID and the local bootstrap script is prepared; confirmed email and successful hosted bootstrap are not yet verified. |
| Login, logout, recovery, reset, session persistence and MFA | IMPLEMENTED | App routes/actions and Supabase SSR clients; hosted flow verification pending. |
| Active profile and role authorization | IMPLEMENTED | `requireOwner` on workspace and server mutations; hosted verification pending. |
| Default-deny RLS, private bucket, audit and idempotency | IMPLEMENTED | SQL policies/functions and policy assertion script; hosted execution pending. |
| Error handling and input validation | IMPLEMENTED | Zod Auth/settings checks, generic errors, guarded redirects; runtime review pending. |
| Independent encrypted DB and object backup tooling | IMPLEMENTED | Backup and verification scripts; not executed without credentials and destination. |
| Backup schedule, failure alert and isolated sample restore | BLOCKED | Disabled workflow template is prepared; operator must provision secure runner secrets, approve artifact retention, enable schedule, test alert and restore. |
| TypeScript, ESLint, unit tests, integration, E2E and build | VERIFIED locally | Rechecked 26-12-2026: TypeScript, ESLint, 7 unit tests, 6 Chromium/Firefox public browser tests, production build and dependency audit passed. Five hosted integration tests are skipped pending installation. |
| Documentation and progress tracker | IMPLEMENTED | Cloud setup, architecture, backup runbook, decisions, traceability and progress updated. |
| Phase 2 completion report | IMPLEMENTED | Partial status records blocked hosted acceptance criteria. |

No Phase 3 business tables, records or posting logic are introduced.
