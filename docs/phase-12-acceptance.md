# Phase 12 Acceptance Record

Status: **IN_PROGRESS**. The local interface changes are implemented, but Phase 12 is not complete until authenticated visual and protected workflow acceptance is recorded.

| Requirement | Local implementation | Verification status |
|---|---|---|
| 12.1 UI inventory and route preservation | Route families documented; no page URL renamed | Static route review; protected route acceptance pending |
| 12.2 Exactly eight primary modules | Registry-driven Carbon sidebar with one expanded group | Unit assertions pass when the final test run is complete; authenticated visual review pending |
| 12.3 Compact Carbon header | Page context, route search, Create, notifications, profile/theme/session controls | Build/static review; authenticated keyboard and responsive review pending |
| 12.4 Global quick create | Authorized actions link to existing forms | Source and role filtering reviewed; authenticated action walkthrough pending |
| 12.5 Dashboard redesign | Four live measures, chart, budget, operations, action-required and recent panels | Unit/type/build checks; hosted values and visual review pending |
| 12.6 Reduce clutter | Definitions moved to Toggletips; empty action panel hidden; compact summaries | Static review; full route visual review pending |
| 12.7 Button alignment | Outside Vanta and Reports use one primary action with More | Static review; browser review pending |
| 12.8 Searchable Settings | Compact permission-filtered directory and profile route | Static review; existing server guards retained; browser role review pending |
| 12.9 Finance navigation | Compact module navigation plus More menu | Static review; authorized navigation exercise pending |
| 12.10 Customer and booking forms | Form grouping; existing regular staff assignment is collapsed, Outside Vanta staffing stays visible | Unit/type checks; authenticated form completion pending |
| 12.11 Shared design refinement | Navigation, action, settings, chart and mobile components use Carbon | Lint/build; full accessibility audit pending |
| 12.12 Tables | Existing shared responsive Carbon table retained | Public suite does not exercise protected financial tables; visual review pending |
| 12.13 Mobile experience | Bottom navigation, safe-area and keyboard handling | Source checks; 9-size matrix and standalone install review pending |
| 12.14 Loading and interactions | Existing route loading/error states retained; form dirty-state protection retained | Public route checks only; authenticated interaction review pending |
| 12.15 Complete visual audit | Evidence folders prepared | Not verified: no MFA owner browser state or required screenshots |
| 12.16 Regression testing | Full local command suite requested | Final results recorded in `docs/testing.md`; hosted workflows and protected browser flows remain blocked |

## Evidence needed to complete

1. Create an authorized MFA-complete Playwright storage state locally at the existing ignored `tests/e2e/.auth/owner.json` path for an isolated synthetic owner, then set `SLA_E2E_ISOLATED=1`. Do not send or commit authentication state. Additional isolated role identities are required for Admin, Accountant and Staff visibility checks.
2. Run the protected workflow matrix against an isolated hosted dataset without changing live business records.
3. Capture and inspect before/after screenshots at every required size and both Carbon themes, including real browser 200% zoom and standalone mobile mode.
4. Compare measured performance to a documented baseline and complete assistive-technology review.

The owner state is not available in this checkout, so the protected acceptance steps remain open. Do not mark Phase 12 complete based on public-route E2E or compilation alone.
