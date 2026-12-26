# Phase 1.10 Implementation Checklist

Scope: responsive layout and UI refinement only. Phase 2 remains unstarted.

| Task | Status | Evidence |
|---|---|---|
| Read AGENTS.md, Development Plan 1.2, decisions and progress | VERIFIED | Source review before edits |
| Inspect existing code, dependencies, Next.js local docs and prior Phase 1 result | VERIFIED | Carbon Sass and Next viewport checked |
| Identify root causes and prerequisites | VERIFIED | See Phase 1.10 report; no database prerequisite |
| Rework responsive shell, navigation and focus handling | IMPLEMENTED | AppShell, AppHeader, AppSidebar |
| Normalize page, section, card and form spacing | IMPLEMENTED | Carbon spacing tokens in app.scss |
| Improve dashboard, tiles, tables and booking form | IMPLEMENTED | Dashboard, page primitives, responsive table, form styles |
| Add validation, authorization and migrations where needed | NOT_APPLICABLE | UI-only Phase 1 prototype; no server write or schema change |
| Add layout and interaction tests | IMPLEMENTED | phase-1.10.spec.ts |
| Verify browser matrix, both themes, drawer and screenshots | VERIFIED | Chromium and Firefox matrix; ten inspected screenshots |
| Run lint, typecheck, unit, E2E and build | VERIFIED | 157 E2E passed, 1 intentional skip; 7 unit tests, lint, typecheck, build passed |
| Update design, testing, issues, progress and completion report | VERIFIED | Phase 1.10 records and report |

## Acceptance targets

- 11 requested viewport sizes, both themes and all six implemented routes.
- No document overflow, navigation overlap, clipped headings or controls, or overlapping summary tiles.
- Drawer opens over the page, traps focus and closes via link, backdrop or Escape; desktop rail exposes icon labels.
- Mobile record cards reveal secondary details; desktop financial table amounts align right.
- Large INR values, the booking form, 200% effective desktop width and real Chromium 200% page zoom remain readable.
- Ten requested screenshots captured and visually inspected.
