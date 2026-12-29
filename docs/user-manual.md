# SLA_CRM user manual

## Sign in

Use the account and MFA method provisioned by the Super Admin. Public registration is intended to stay disabled. Use Forgot password to request a recovery link; do not share that link or an MFA code.

## Customers and bookings

Create or edit a customer in Customers. Create a booking with one or more meal sessions, each with its own date, time, meal type, menu, plate counts and pricing. Save drafts when policy verification or payment setup is incomplete. Confirmations and payments require the verified hosted business policy and active posting gates.

## Documents

Authorized users can issue quotation, booking-confirmation and receipt PDFs from the Documents workflows. Receipts require a posted payment. PDFs are stored in a private bucket and downloaded through an authenticated route. WhatsApp sharing opens a message for user review; the CRM does not send automatically.

## Calendar and reports

Calendar and reports use Asia/Kolkata business dates. CSV and PDF exports are available to the owner. XLSX exports are also available; INR amounts are text cells to preserve exact paise. Report values are marked provisional when cost/revenue allocations are unresolved.

## Finance and expenses

Finance pages show ledger movements, expenses, suppliers, balances and owner contributions/withdrawals separately. A payment is not an expense twice. Use linked reversals with a reason for corrections; do not overwrite posted history. Current posting gates may keep forms disabled until hosted acceptance.

The owner-only Booking allocations page lets the Super Admin enter exact shares for an incurred bill across multiple bookings after the Phase 10 migration and Phase 5 gate are available. It rejects a split that does not equal the bill to the paise. These allocation rows are visible in the allocation history but are not yet included in event profitability reports.

## Customer recovery

Archived customers appear in Settings → Recycle bin. Restore brings the customer back for new work and retains old booking/payment history. Restore depends on the Phase 10 hosted migration being installed.

## Current limitations

CSV/XLSX imports and advanced office-file document validation are not available. The multi-booking allocation editor remains blocked until its hosted migration and posting gate pass, and its report attribution is unfinished. Budget and notification services may show unavailable status until their hosted repair/deployment checks pass. Contact the Super Admin for a blocked control; do not retry financial writes with altered data to bypass a guard.
