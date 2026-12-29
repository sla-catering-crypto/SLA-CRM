# SLA-CRM

CRM for Sri Lakshmi Ammavari Catering Services. The repository contains the responsive Carbon application and locally implemented workflows for bookings, customers, Outside Vanta, staff wages, finance, reports, documents, budgets, user administration, notifications, PWA support, and record lifecycle management.

## Project status

The local application has implementation work through Phase 13. Full phase acceptance and production readiness are **not complete**. Hosted database behavior, authenticated owner and role workflows, financial acceptance, and recovery still require verification.

| Phase | Status | Summary |
|---|---|---|
| 0, 1, 1.10 | Completed | Project foundation, Carbon design system, responsive shell, safe draft recovery, and visual checks. |
| 2, 3 | In progress | Supabase security and core booking/payment workflows are implemented locally; hosted setup and acceptance remain incomplete. |
| 4, 5, 6 | Blocked | Outside Vanta and finance code exists, but posting/release acceptance and restore verification are incomplete. The Phase 5 posting gate remains disabled. |
| 7–12 | In progress | Documents, reporting, calendar, budgets, notifications, user administration, performance work, navigation, and record management have local implementations; authenticated and hosted acceptance remains. |
| 13 | In progress | Local defensive security hardening and public regression tests pass. Owner-supplied SQL output confirms structural repairs 026–028; synthetic Recycle Bin deletion, role isolation, and backup restoration remain unverified. |

See the [progress tracker](docs/progress.md) for phase-by-phase status and [known issues](docs/known-issues.md) for current blockers.

## Technology

- Next.js 16.5.3, React 19, TypeScript, and the App Router
- IBM Carbon Design System and Carbon Charts
- Supabase Auth, PostgreSQL, RLS, and private Storage
- pnpm 10.31.0; Node.js `>=24 <27`
- Vitest and Playwright

## Local setup

Use the existing Supabase Cloud project configured for this application. Docker, a local PostgreSQL server, and a local Supabase stack are not required.

1. Install Node.js 24 or later within the supported range and pnpm 10.31.0.
2. Install dependencies and create the ignored environment file:

   ```sh
   pnpm install --frozen-lockfile
   cp .env.example .env.local
   ```

   On PowerShell, use `Copy-Item .env.example .env.local` instead of `cp` if needed.

3. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_APP_URL` in `.env.local`. Keep server-only keys out of browser variables. The VAPID and Supabase Auth Admin settings are only needed for their related features. Never commit `.env.local` or send its values through chat.
4. Start the app:

   ```sh
   pnpm dev
   ```

Open <http://localhost:3000>. More details are in [environment setup](docs/environment-setup.md). Public signup and hosted Auth settings must be checked in Supabase before live use.

## Quality checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm build
```

Additional UI and performance commands:

```sh
pnpm test:ui
pnpm audit:ui:inventory
pnpm perf:profile
```

The latest local Phase 13 run passed TypeScript and ESLint, 128 unit tests, 160 Playwright tests, and the production build. Thirty-one hosted integration tests and six owner-only browser checks were skipped because isolated hosted identities/session state are unavailable. Public-route tests do not certify authenticated workflows.

## Security and deployment status

- Keep `.env.local`, service credentials, database credentials, and private keys out of Git. `.env.example` contains placeholders.
- Database installers and repair scripts under [`supabase/manual/`](supabase/manual/) require review and must only be run against the intended environment. Read-only verification scripts do not install migrations.
- Owner-supplied output confirms migration markers 026–028, the Recycle Bin RPC ordering, recent-TOTP MFA helper grants/source, and the enabled audit immutability trigger. The synthetic list/delete workflow is not yet verified.
- Auth configuration, full RLS and role isolation, the backup failure alert, and a database-plus-private-object restore rehearsal remain open.
- No production deployment or posting-gate activation is represented by this repository status.

See the [Phase 13 security report](docs/security/security-audit.md), [acceptance checklist](docs/security/phase-13-acceptance.md), and [backup recovery guide](docs/backup-recovery.md).

## Screenshots and reports

- [Phase 1 screenshots](artifacts/phase-1/)
- [Phase 7 synthetic document evidence](artifacts/phase-7/)
- [UI audit evidence](docs/screenshots/ui-audit/README.md)
- [Application-wide UI audit](docs/ui-audit/report.md)

## Architecture and operator guides

- [Development plan](docs/SLA_CRM_Development_Plan.md)
- [Architecture](docs/architecture.md)
- [Database](docs/database.md)
- [Security](docs/security.md)
- [Authentication](docs/authentication.md)
- [Financial rules](docs/financial-rules.md)
- [Deployment](docs/deployment.md)
- [Environment setup](docs/environment-setup.md)
- [Owner manual](docs/admin-manual.md)
