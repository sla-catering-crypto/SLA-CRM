# Wage Settlements

## Recognition

Agreed salary is a commitment while an assignment is planned. An explicit owner confirmation of completed work or an earned wage obligation creates one `expenses` row with `source_type = 'booking_staff'` and the assignment UUID as `source_id`. The partial unique index prevents multiple active wage expenses for one worker-day.

## Payment ledger

The expense is the cost record. Salary settlements are outgoing `money_movements` with `movement_type = 'staff_salary_payment'` and a reference to the expense. They reduce the payable and the selected cash/bank account; they do not create additional expense. A linked reversal is another movement and is never an in-place edit. An immutable payment detail row stores transaction time, transfer method, optional recipient details, and private proof path.

Cash uses an active cash account. UPI and Bank Transfer use an active bank account. UPI requires a reference and accepts an optional recipient UPI ID. Bank Transfer requires a reference and transfer type. No PIN, OTP, or online banking password is collected. A payment proof attachment is optional and does not prove settlement by itself.

The database validates exact two-decimal amounts, active account type, policy-allowed methods, remaining salary, duplicate transaction references, request idempotency, owner/MFA authorization, and wage-row concurrency. Reversals preserve the original and restore the due amount. Adjustments require a reason, preserve history, and update the single incurred expense rather than creating another cost.

## Gate

All wage posting RPCs check the private `phase4_financial_posting` gate. Its default is false. Do not enable it until Phase 3.14 owner tests and policy/RLS review are complete and recorded. The prepared SQL Editor gate script is not executed.
