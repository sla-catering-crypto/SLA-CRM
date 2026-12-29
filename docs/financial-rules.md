# Financial Rules

## Approved Phase 3.12 policy

- Currency is INR with two decimal places. Dates and transaction periods use Asia/Kolkata; time input is 12-hour AM/PM.
- The business is GST-unregistered. GST collection and GST tax invoices are disabled. No GST percentage or GST amount is calculated or displayed.
- Per-plate pricing and fixed pricing for individual meal sessions are enabled. Per-plate food total is billable plates multiplied by the agreed rate. A session fixed contract is its agreed fixed fee. A whole-function fixed contract needs an approved allocation across sessions and remains unsupported until that decision is recorded.
- An advance is optional. The minimum is ₹0.00. Booking confirmation with zero advance creates no money movement. Multiple payments are allowed.
- Payment methods are Cash, UPI and Bank Transfer. Cash uses a Cash receiving account. UPI and Bank Transfer use an actual Bank account.
- Excess customer payments become customer credit. Vehicle charges are kept separate from food pricing.
- Fixed and percentage discounts are enabled. Percentage discount applies to the full pre-discount subtotal: food, vehicle and additional charges. It is rounded half-up to the nearest paise. A discount cannot exceed its eligible subtotal.
- Cancellations are case by case and require explicit Super Admin confirmation. Completed meal session charges are preserved. Retained charges are recorded separately; an advance is never automatically forfeited. Any refund due is posted as an immutable refund movement.

## Exact arithmetic

INR amounts use PostgreSQL `NUMERIC(16,2)` and `decimal.js` for browser previews and server-side calculation. Database RPCs recompute authoritative booking totals inside the transaction. Client totals are presentation only. Posted movements use actual transaction dates, actor IDs and idempotency keys. Reversals are linked append-only movements; original history is never overwritten.

## Payment accounts and reconciliation

Cash and Bank accounts share the existing `accounts` table and `money_movements` ledger. A one-time opening balance is an `opening_balance` movement on its actual date. It affects available funds only; it is not revenue, an expense or customer cash received. Account balance is the opening balance plus receipts less refunds and linked reversal effects.

UPI is a channel configured against an active Bank account. Each UPI payment records its selected UPI configuration as metadata and credits the linked bank account once. It does not create a separate UPI balance or bank movement. The synthetic fixture is opening Bank balance 10,000 + UPI receipt 5,000 + bank transfer 3,000 = Bank balance 18,000; there is no extra UPI 5,000. The exact decimal unit test passes. Hosted ledger reconciliation remains unverified.

## Formulas

- Per-plate session food subtotal = billable plates × plate rate.
- Fixed-session food subtotal = agreed fixed session fee.
- Eligible subtotal = sum of session food subtotals + vehicle charge + additional charges.
- Fixed discount = entered INR amount, limited to the eligible subtotal.
- Percentage discount = eligible subtotal × percentage, rounded half-up to paise.
- Grand total = eligible subtotal − discount. GST is not added.
- Net collected = advances + payments − refunds ± linked reversal adjustments.
- Outstanding = max(grand total − net collected, 0).
- Customer credit = max(net collected − grand total, 0).
- Cancellation refund due = max(net collected − Super Admin approved retained charge, 0). Retained charge cannot be below completed session food charges.

## Session revenue gate

Booking-level vehicle/additional charges and discounts have not been allocated across completed sessions. Session completion can be recorded, but earned-revenue reporting and whole-function fixed contracts remain blocked until the owner confirms an allocation policy. Cancellation after a completed session is also blocked when shared charges or discounts need allocation. The existing largest-remainder allocation is synthetic arithmetic and is not treated as an approved business rule.

## GST changes

Changing GST registration status or enabling collection/invoices requires current registration evidence, accountant-reviewed tax configuration and a separately reviewed migration. The current policy RPC rejects GST activation. Tax rates, tax timing and invoice behavior have not been invented.

## Phase 5 purchases, settlements, and reporting

- Purchases are recorded once as `expenses`; line items describe the bill and are not additional expense rows.
- Each item line is rounded to paise before summing. Bill total is item/quick subtotal less discount plus additional charges, delivery and an explicit signed rounding adjustment. Server RPCs recalculate the total independently.
- Purchase date, incurred date, optional service date and actual settlement date are distinct. Cash flow follows movement dates. General overhead follows incurred date. Direct costs follow completed session service dates; until completion or allocation, the unmatched amount is shown as pending.
- A shared booking cost uses eligible session base charges as weights, orders sessions by service timestamp and ID, rounds shares half-up to paise, and puts the residual on the last eligible session. Shared costs over unrelated bookings are not implemented.
- Supplier payments reduce supplier payable and available account funds; they do not create another expense. Settlement is locked to the expense row and cannot exceed its remaining amount.
- Owner contributions/withdrawals affect funds only. Transfers create a paired outflow/inflow and do not affect consolidated funds, revenue, expense or result. UPI links to an existing bank account and has no independent balance.
- Reconciliation stores system/actual/difference for the requested date and does not post a balance correction. A revised observation records an immutable revision with reason.
- Asset purchases are reported separately from operating result. No statutory profit/tax computation is claimed.
- Phase 5 dashboard values stay provisional because approved session allocation for booking-level charges and discounts is still unresolved. The Phase 5 gate depends on the Phase 4 gate and remains false until owner acceptance.

## Phase 6 integrated arithmetic fixture

`tests/unit/finance.test.ts` independently checks the Phase 6 scenario using exact decimal helpers: ₹100,000 regular booking; ₹90,000 regular collections and ₹10,000 due; ₹20,000 Outside Vanta revenue/collection; ₹110,000 total collections; ₹55,000 incurred costs; ₹10,000 supplier due; ₹5,000 staff due; ₹65,000 operating result; and closing cash/bank of ₹20,000/₹105,000. These are synthetic calculation assertions, not hosted ledger evidence. The scenario assumes both bookings are earned and is not approval to remove the existing reporting allocation gate.

## Phase 4 worker-day wages

Agreed daily wages remain commitments while an assignment is planned. An owner confirms completed work or an earned wage obligation explicitly before one expense is created for that worker-day. Linking the same assignment to breakfast, lunch, and dinner does not multiply the expense. A second workday is a separate assignment and obligation.

Salary payments are outgoing movements in the existing `money_movements` ledger and reduce the selected cash or bank balance. They reduce the wage payable but do not create a second expense. Linked reversals restore the payable and the account balance. A salary adjustment after incurrence requires a reason and immutable `expense_adjustments` history; a new amount below net payments is rejected until the excess is reversed. Event cancellation does not delete incurred wage obligations or payment history.

Customer charges and collections remain separate from wages. Estimated contribution is customer charges less agreed wages and is provisional. Actual contribution is not shown until eligible earned revenue and all direct costs are verified. No Phase 5 purchase or bill workflow is included in Phase 4.
# Phase 7 document and report rules

PDF quotation generation reads existing pricing snapshots and does not confirm a booking, post revenue, record a payment or change cash. Receipt generation reads only a posted customer movement and never creates a movement. Customer receipt snapshots preserve the payment date/time, method, masked reference and before/after balance context. Reversals remain linked to the original payment and are visibly marked.

Report measures reuse the Phase 5 finance snapshot. Event contribution remains provisional because booking-wide charges and discounts have no approved service-session allocation. Charts and exports never convert missing history into zero-valued facts; unavailable data is identified. Cash flow excludes internal transfers from its consolidated transaction list and keeps collections, owner contributions, expenses paid and owner withdrawals as separate categories.

## Phase 8 monthly operating budgets

Budget consumption is eligible incurred expense by purchase date for supplier purchases, work date for worker wages, and incurred date for other overhead. Net linked settlements are displayed separately as paid/pending and do not add consumption. Reversed expenses, assets, customer refunds, owner movements and internal transfers are excluded. Calculations use numeric(16,2) in PostgreSQL and decimal.js in TypeScript. A budget is not a transaction and does not affect cash, revenue or profit. See docs/budget-calculations.md for examples and formulas.
