# SLA-CRM

Sri Lakshmi Ammavari Catering Services CRM foundation. This repository currently contains the completed Phase 0 and Phase 1 work: project setup, Carbon design foundation, responsive application shell, synthetic dashboard, multi-session booking form prototype and safe local draft recovery.

## Project status

| Phase | Status | Scope |
|---|---|---|
| 0 | Completed | Project initialization and technology compatibility validation |
| 1 | Completed | Carbon UI foundation, themes, responsive shell, synthetic dashboard, booking form foundation and development-only safe drafts |
| 2 through 10 | Not started | Supabase/authentication and the later business, finance, reporting and PWA phases |

See [the progress tracker](docs/progress.md) and [Phase 1 completion report](docs/phase-1-completion-report.md) for acceptance evidence and known limitations. Phase 2 has not started.

## What's in Phase 1

- Next.js App Router with React 19 and strict TypeScript.
- IBM Carbon React, Carbon Sass, Carbon Grid and IBM Plex font configuration.
- Gray 10, Gray 100 and system theme preferences.
- Responsive workspace shell with Dashboard, Customers, Outside Vanta, Finance and Settings navigation.
- Clearly labeled synthetic dashboard data and INR/date formatting for India.
- UI-only booking form with multiple independently configured meal sessions.
- Opt-in IndexedDB draft recovery in development. It saves only approved meal-session fields for a synthetic identity. Draft persistence is disabled in production until authenticated identity isolation is implemented.

No production authentication, database, customer storage, financial posting or deployment is included yet.

## Requirements

- Node.js 24 LTS (supported range: `>=24 <27`).
- pnpm 10.31.0.
- Chromium for Playwright browser tests. Install it with `pnpm exec playwright install chromium` if it is not already available.

The package manifest pins the package manager version. Check it with:

```sh
node --version
pnpm --version
```

## Local setup

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:3000>. Phase 1 does not require environment variables or a Supabase project. `.env.example` contains placeholders for future phases only.

## Quality checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm build
```

`pnpm test:integration` currently has no integration cases; it exits successfully with `--passWithNoTests`. Playwright starts the development server automatically because Phase 1 draft recovery is disabled in production. The production build can be previewed with:

```sh
pnpm start
```

## Screenshots

Phase 1 dashboard, booking form and draft recovery screenshots are in [`artifacts/phase-1/`](artifacts/phase-1/).

## Architecture and decisions

- [Architecture](docs/architecture.md)
- [Design system](docs/design-system.md)
- [Shared components](docs/component-library.md)
- [Safe draft recovery](docs/draft-recovery.md)
- [Testing](docs/testing.md)
- [Decisions and business decision gates](docs/decisions.md)
- [Development plan](docs/SLA_CRM_Development_Plan.md)
