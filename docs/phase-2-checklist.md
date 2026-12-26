# Phase 2 implementation checklist

Status: IN_PROGRESS. Supabase Cloud only; no Docker or local PostgreSQL.

| Task | State | Evidence / remaining check |
|---|---|---|
| Read plan, prior results, repository and Next.js local guides | VERIFIED | Plan P2 and prior Phase 1.10 state reviewed. |
| Pin official SSR/JS packages and local public environment | IMPLEMENTED | `package.json`, lockfile, `.env.example`, ignored `.env.local`. |
| Prepare ten timestamped migrations and consolidated SQL | IMPLEMENTED | `supabase/migrations/`, `supabase/install_phase2.sql`. |
| Review hosted objects and migration history | BLOCKED | Requires Dashboard or authenticated CLI access before installation. |
| Configure Auth signup, TOTP, recovery mail, redirects and rate limits | BLOCKED | Dashboard operator action required. |
| Create verified initial Auth user and single owner profile | BLOCKED | Dashboard user creation then `supabase/owner-bootstrap.sql`; UUID/email verification required. |
| Login, logout, recovery, reset, session persistence and MFA | IMPLEMENTED | App routes/actions and Supabase SSR clients; hosted flow verification pending. |
| Active profile and role authorization | IMPLEMENTED | `requireOwner` on workspace and server mutations; hosted verification pending. |
| Default-deny RLS, private bucket, audit and idempotency | IMPLEMENTED | SQL policies/functions and policy assertion script; hosted execution pending. |
| Error handling and input validation | IMPLEMENTED | Zod Auth/settings checks, generic errors, guarded redirects; runtime review pending. |
| Independent encrypted DB and object backup tooling | IMPLEMENTED | Backup and verification scripts; not executed without credentials and destination. |
| Backup schedule, failure alert and isolated sample restore | BLOCKED | Disabled workflow template is prepared; operator must provision secure runner secrets, approve artifact retention, enable schedule, test alert and restore. |
| TypeScript, ESLint, unit tests, integration, E2E and build | VERIFIED locally | TypeScript, ESLint, 7 unit tests, 6 public browser tests and build passed; hosted integration is skipped pending installation. |
| Documentation and progress tracker | IMPLEMENTED | Cloud setup, architecture, backup runbook, decisions, traceability and progress updated. |
| Phase 2 completion report | IMPLEMENTED | Partial status records blocked hosted acceptance criteria. |

No Phase 3 business tables, records or posting logic are introduced.
