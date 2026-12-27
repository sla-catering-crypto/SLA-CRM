# User Acceptance Testing — Release 1.0

## Safety and setup

Run only against an isolated authorized Supabase Cloud environment with synthetic records and an MFA-complete owner test account. Do not run financial acceptance against live business records. Keep posting gates closed until prerequisite Phase 3.14/4 verification and owner approval for the controlled test window. Capture request keys and synthetic record IDs in the test report; never record credentials.

## Workflow status

| Workflow | Acceptance sequence | Status |
|---|---|---|
| A — Regular catering | Create synthetic customer; draft multi-meal booking/menu/pricing; apply policy discount; confirm zero advance and with advance; refresh; complete sessions; collect remainder; check outstanding/history | BLOCKED — isolated owner session and gate evidence unavailable |
| B — Outside Vanta | Create event; add worker-days; link several meals without duplicate wage; incur wage; make partial and final settlement; verify event/finance totals | BLOCKED |
| C — Shop purchases | Create supplier and itemized purchase; upload private bill; settle partially and fully; verify expense once and supplier due | BLOCKED |
| D — Owner transactions | Record contribution and withdrawal; verify funds change without revenue/expense change | BLOCKED |
| E — Transfers | Transfer cash→bank and bank→cash; verify paired movements and unchanged consolidated funds | BLOCKED |
| F — Cancellation | Confirm with advance; cancel eligible session; preserve completed charges; record approved retention/refund; verify history | BLOCKED — owner allocation decisions may restrict mixed completed sessions |
| G — Weak network | Save approved draft fields offline; reconnect; retry keyed submission; verify no duplicate | BLOCKED — browser environment and isolated test account unavailable |

## Additional acceptance checks

- Test non-owner and anonymous access against owner routes, RPCs, tables and Storage.
- Exercise zero-advance confirmation with no payment account and a payment-enabled booking with a valid active account.
- Double-submit and retry financial requests; test concurrent settlement and stale edit revisions.
- Test failed storage upload, invalid signature, size boundary, signed-link expiry, refresh during submit and session expiry.
- Check customer, booking, finance and file state after refresh, including exact stored amount and audit/reversal history.

No acceptance test in this document is marked passed. Attach dated browser and hosted evidence after the isolated run.
