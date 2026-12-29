# Dependency and Build Security

## Inventory

Application versions in `package.json` include Next.js 16.5.3, React 19.3.1, Supabase SSR 0.12.7 / JS 2.121.0, Carbon React 1.123.0, Carbon Charts 1.27.28, `@react-pdf/renderer` 4.9.2, `web-push` 4.0.0, TypeScript 5.9.3, ESLint 10.17.0, Vitest 4.1.12 and Playwright 1.66.1. The committed lockfile is `pnpm-lock.yaml`; declared local runtime range is Node 24–26.

## Audit result

`npm.cmd exec --yes --package=pnpm@10.31.0 -- pnpm audit --json` completed with **0 info, 0 low, 0 moderate, 0 high and 0 critical advisories** across 722 dependencies. No dependency was upgraded or forced. Lint, types, tests, E2E and production build are reported in `phase-13-acceptance.md`.

Gitleaks and TruffleHog were not available in the current toolchain. Therefore this audit does not claim an independent full-history secret scan. `.env.local` is ignored; `.env.example` contains placeholders after removal of an unassigned token-shaped line. The VAPID private key remains server-only and is reported by variable name only.

## Remaining work

Repeat the package audit in CI and before deployment. Add a supported secret scanner to CI after owner review, scanning tracked history without printing matched values. Review and pin GitHub Action dependencies before enabling the currently disabled backup workflow. No npm package change is needed based on the audit result.
