# Release 1.0 Requirements Traceability

Status is based on source review and available evidence. `Implemented but unverified` means code exists but required hosted/browser/owner evidence is absent.

| Requirement | Current implementation | Status | Evidence or blocker |
|---|---|---|---|
| Supabase Cloud only; no Docker/local database | App uses Supabase SSR and hosted Postgres/Storage configuration | Implemented and verified locally | `.env.example`, `src/lib/supabase`; no Docker workflow added |
| Super Admin login, logout, recovery, MFA, session persistence | Auth routes, owner/AAL2 guard, TOTP UI and server checks | Implemented but unverified | Hosted profile, signup setting, recovery mail and MFA enrollment require Dashboard/owner test |
| Public registration disabled | No public registration UI | Blocked | Latest owner-reported Dashboard response said signup was enabled; disable and verify in Auth settings |
| Customer records and safe search | Server actions, validation and restricted RPC | Implemented but unverified | No authenticated synthetic hosted workflow |
| Multi-session bookings and draft recovery | Booking form, session model, safe draft allowlist and SQL RPC | Implemented but unverified | No current owner E2E or hosted persistence check |
| Booking confirmation with zero advance | SQL/RPC path allows zero and does not require payment account for zero amount | Implemented but unverified | Phase 3.14 owner acceptance has not been demonstrated in this session |
| Payment collection, refund, cancellation, correction history | Atomic owner RPCs, request keys and linked reversal model | Implemented but unverified | Isolated hosted idempotency/concurrency and persistence checks missing |
| Approved pricing and discount policy | Business policy RPC and full-subtotal discount basis | Implemented but unverified | Owner selected full subtotal; active hosted policy not freshly checked |
| GST/tax behavior | GST collection/invoices remain disabled | Implemented and verified in source | Accountant review required before any future activation |
| Outside Vanta staff/day/session assignment and wages | Phase 4 tables, RPCs and UI | Implemented but unverified | No owner synthetic acceptance; gate evidence incomplete |
| Finance expenses, suppliers, bills, owner movements and transfers | Migration 015, RPCs and UI | Implemented but unverified | Owner supplied structural results; gate is reported false, workflows not run |
| Finance reconciliation/report correctness | Decimal calculation and reporting models | Partially implemented | Booking-level session allocation and cross-booking shared costs remain unresolved; full-history query scale not measured |
| RLS and least-privilege access | Policies and revoked direct writes in migrations | Implemented but unverified | Owner supplied selected structural outputs; non-owner session test missing |
| Private bill/payment files | Private buckets, scoped policies, signature checks and signed bill redirect | Implemented but unverified | No isolated upload/download denial, hash or expiration E2E |
| Backup and recovery | Encrypted DB/object scripts and disabled workflow | Partially implemented | No scheduled backup run, restore rehearsal, failure alert drill or measured RTO/RPO |
| Mobile-first accessible Carbon UI | Carbon shell, responsive components and themes | Implemented but unverified | Historical Phase 1 tests exist; current authenticated release matrix and WCAG audit absent |
| Production observability and rate limits | Sanitized UI messages and hosting workflow scaffolding | Partially implemented | Production monitoring, Dashboard Auth limits, alert routing and spend alerts not verified |
| Error boundaries, route errors and not-found state | Workspace/root/global fallbacks and a safe not-found route | Implemented but unverified | Public 404 is covered in E2E; injected rendering failure and deployed monitoring are not tested |
| Production deployment and custom domain | Vercel preparation only | Blocked | No deployment or DNS action is authorized; callback/HTTPS smoke tests pending |
| Phase 6 workflow A–G | Procedures written in UAT plan | Blocked | Isolated hosted test identity/environment absent; Phase 5 gate is closed |
| Phase 7+ features | Calendar, quotations, receipts/export, sharing and later roadmap | Deferred to a later approved phase | Not part of Release 1.0 gate |
