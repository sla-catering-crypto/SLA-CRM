# Phase 10 acceptance record

## Status

**IN_PROGRESS / hosted and full acceptance BLOCKED.** Phase 9 role acceptance remains incomplete. The owner supplied marker rows 015–020 and 021. An earlier verification output showed Phase 10 objects absent, but the latest diagnostic result set 8 resolves all three expected public tables and five RPC signatures. These outputs conflict or represent different times/sessions. The owner has not supplied all diagnostic/verifier result sets or a successful Phase 8 budget RPC call. Do not rerun the installer or edit the marker. This workspace did not change hosted SQL, production data, posting gates or deployment.

The latest owner-supplied marker rows show 015–021 present: 015 at 04:12:40 UTC, 016 at 09:54:09 UTC, 017 at 09:54:34 UTC, 018 at 11:19:50 UTC, 019 at 16:09:00 UTC, 020 at 16:25:16 UTC, and 021 at 17:46:11 UTC on 2026-12-27. These timestamps verify marker rows only.

## Subphase evidence

| Subphase | Local status | Acceptance evidence still required |
|---|---|---|
| 10.1 Monthly financial closing | Partial | Verify exact hosted columns, owner policies, RPC ACL and trigger definitions, then test a prior month with synthetic accounts/reconciliations and verify the immutable snapshot. |
| 10.2 Period locking and reopening | Partial | After full hosted object/security verification, attempt writes on closed and reopened synthetic periods and confirm owner MFA, audit history and date guards. |
| 10.3 Multi-booking expense allocation | Partial | Expected public names now resolve in the latest diagnostic. Verify hosted object shapes/RPC ACL and Phase 5 gate, then split one synthetic bill and integrate/reconcile attribution in event reports. |
| 10.4 Quotation revision management | Partial | Issue two distinct quotation requests for one synthetic booking; prove revisions increment, snapshots differ only as expected, older PDFs remain downloadable. |
| 10.5 Advanced document management | Partial | Existing PDF documents are immutable and private. Advanced office-file validation, image conversion policy and owner device upload checks remain. |
| 10.6 Professional Excel exports | Implemented locally | XLSX route/build and public E2E pass; unit coverage checks ZIP/workbook structure, formula-safe text and exact INR text. Owner download, Excel app-open, large-data and all report type cases remain. |
| 10.7 Controlled CSV/XLSX imports | Not implemented | Preview, validation, duplicate review, staged import, explicit owner approval, row-level errors, audit and rollback tests. |
| 10.8 Recycle bin and recovery | Partial | Archived-customer listing is available and the latest diagnostic finds the expected restore RPC signature. Verify its ACL/body, then test restore and idempotent retry while preserving history. Other recovery scopes remain. |
| 10.9 Advanced financial analytics | Partial | Existing dashboard/reports provide exact-decimal summaries but revenue and operating result remain provisional under the approved unresolved allocation gate. Financial parity fixture and hosted read checks are pending. |
| 10.10 Owner investment/withdrawal analytics | Partial | Dedicated date-range/monthly RPC and page exist; expected RPC signature resolves. Verify its ACL/body and totals against owner movement/reversal fixtures. |
| 10.11 Business administration/system information | Partial | Runtime and finance-readiness information is shown without secrets; migration history and backup state are not claimed from the client. |
| 10.12 Backup/disaster recovery | Blocked | The existing archive verifier checks integrity only. An isolated database and private-object restore, count/hash reconciliation and alert drill are not available. |
| 10.13 Complete application audit | In progress | Full navigation, permission, form, upload, download, console and error-path review remains. Phase 9 role authorization is incomplete. |
| 10.14 Performance optimization | Not verified | Representative hosted data and measured query/browser profiles are unavailable. Existing full-history reads remain a scaling risk. |
| 10.15 Responsive refinement | Partial | Shared Carbon patterns and prior viewport checks exist. New screens need both-theme checks at the required mobile/tablet/desktop sizes. |
| 10.16 End-to-end acceptance | In progress | Latest public suite passes 14/14 across Chromium and Firefox, including recovery and anonymous guards for Phase 10 routes. Authenticated role/finance E2E requires a controlled hosted fixture. |
| 10.17 Final quality | In progress | Re-run after latest exact allocation validation/editor changes. Hosted and authenticated suites remain unavailable. |
| 10.18 Documentation | In progress | Core final documents are created; owner acceptance evidence and actual migration/restore results remain to be added after verification. |

## Migration preparation

- `supabase/migrations/20261227002100_021_phase10_financial_controls_and_recovery.sql` adds append-only period events, database-verified month-end reconciliation snapshots, lock-serialized reconciliation/period changes, closed-period guards, exact owner-entered multi-booking allocation revisions, customer restore and quotation revision sequencing.
- `supabase/manual/preflight_phase10.sql` reports required markers and pre-existing objects without mutation.
- `supabase/manual/install_phase10.sql` is a consolidated SQL Editor script and byte-identical copy of migration 021. It aborts if migration 019/020, Phase 9, or other prerequisites are missing; it never modifies existing markers or business rows.
- `supabase/manual/verify_phase10.sql` reads marker/object/RLS/grant/trigger/function parity.

The SQL is prepared for review only in this workspace. The owner-provided marker output shows marker 021 exists. The latest diagnostic result set confirms expected public names resolve, but an earlier result set reported them absent; RLS, exact shapes, grants, policies, triggers and behavior still need full verification. No live migration can be called verified. The multi-booking allocation screen is local only; these rows do not yet feed the event profitability report, so the feature is not accepted for production financial analysis.

## Safe execution sequence

1. Run `supabase/manual/verify_phase10.sql` in the same project/session and provide all result sets, especially table columns/RLS/grants, policies, RPC ACLs, triggers and marker rows.
2. If any result conflicts with the latest diagnostic, rerun the read-only diagnostic in that same SQL Editor tab and save all eight result sets. Check schema names, overloads, partial helper functions, triggers and policies.
3. Review the full catalog results before deciding whether a repair is needed. Do not change marker 021.
4. Do not run `supabase/manual/install_phase10.sql` while marker 021 exists; a blind rerun cannot resolve conflicting object checks.
5. After full verification, use isolated synthetic records and a controlled owner MFA session. Do not enable any posting gate to make a test pass.
6. Use isolated synthetic records and a controlled owner MFA session for functional tests. Do not enable any posting gate to make a test pass.

## Known blocker

Earlier owner output showed missing Phase 10 objects, while the latest diagnostic confirms expected public table/RPC names resolve. Full same-session verifier results are needed to resolve the discrepancy and check security controls. Do not rerun the installer or alter markers. Phase 8 budget RPC execution and notification delivery remain unresolved. Phase 10 finance mutations stay guarded by the existing Phase 5 gate and owner MFA. Controlled CSV/XLSX imports, advanced document validation, database-plus-object restore rehearsal, and full responsive/performance verification remain incomplete.
