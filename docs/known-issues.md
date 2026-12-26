# Known Issues and Risk Register

## Initial risk register

| ID | Risk | Likelihood / impact | Owner | Mitigation / trigger | Status |
|---|---|---|---|---|---|
| K01 | Tax or invoice assumptions could cause incorrect financial postings. | Medium / Critical | G. Harsha and accountant | Resolve documented tax gate with current official guidance before P3; keep affected posting disabled. | OPEN — planned gate |
| K02 | Pricing, cancellation and shared-charge rules are not yet confirmed. | Medium / High | G. Harsha | Confirm written policy before P3; do not infer business rules. | OPEN — planned gate |
| K03 | Machine default runtime is Node 26 Current while CI/deployment target is Node 24 LTS. | Low / Low | Engineering | Node 24.24.0 was provisioned and all Phase 0 checks passed under it. | MITIGATED |
| K04 | The supplied workspace initially had no Git repository metadata. | Certain / Low | Workspace owner | Initialized repository on `main`, committed Phase 0/1 files and pushed to `origin/main`. | RESOLVED |
| K05 | Browser requires Carbon IBM Plex font delivery from IBM's documented Akamai CDN configuration. | Low / Medium | Engineering | Production CSS uses Carbon's official CDN mode; verify network/font policy in deployment environment before release. | TRACKED |
| K06 | Launch without verified backups or role isolation could lose or expose business records. | Low / Critical | Engineering and owner | P2 establishes recovery/security; P6 blocks launch until restore and isolation tests pass. | OPEN — planned gate |
| K07 | Next's ESLint 10 supported configuration includes plugins whose package peer ranges still end at ESLint 9. | Low / Low | Engineering | Next.js documents ESLint 10 compatibility from 16.4 and this peer-warning condition; lint and build are verified directly. Revisit when plugin peer metadata catches up. | TRACKED |

## Current known issues

- No production business workflow or persisted business data exists; Phase 1 only supplies a synthetic dashboard and a UI-only booking prototype.
- Phase 2 migrations and hosted integration tests are prepared but have not been applied or executed against the existing Supabase Cloud project. The hosted schema and migration history still require review.
- Full WCAG 2.2 AA audit and assistive-technology testing remain unverified; Phase 1 has automated semantic, keyboard and responsive checks.
- Browser font loading depends on the Carbon documented CDN configuration and must be checked against deployment network policy.

## Phase 1.10 visual review

No layout defect remains in the ten inspected screenshots or the Chromium and Firefox viewport matrix. Real-device assistive-technology review remains covered by the WCAG audit item above.

## Phase 2 operational blockers

- Initial owner Auth user, disabled public signup, recovery SMTP, TOTP settings and verified owner bootstrap require Supabase Dashboard access.
- Hosted RLS/Storage isolation, owner recovery, audit and idempotency cannot be claimed verified before migrations are installed and synthetic test identities are available.
- The encrypted backup workflow is disabled pending protected credentials, approved independent artifact retention/destination, failure-alert drill and an isolated sample restore. Database backups do not include private object contents.
- Existing Phase 1 authenticated UI regression suites require an ignored MFA-complete storage-state fixture. The anonymous Phase 2 suite runs in CI without one.
