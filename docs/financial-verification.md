# Financial Verification

## Local exact-decimal checks

Money arithmetic uses `decimal.js` in application calculations and `NUMERIC(16,2)` in PostgreSQL migrations. INR presentation uses BigInt-based paise formatting. The Phase 5 unit suite covers expense item extensions, deterministic allocation, account balances, supplier settlement, reversals, transfers, owner movements, and large NUMERIC-boundary values.

An integrated Phase 6 fixture was added to `tests/unit/finance.test.ts`. Inputs and expected results:

| Scenario | Expected result |
|---|---:|
| Opening cash / bank | ₹20,000.00 / ₹30,000.00 |
| Regular: 500 × ₹200 + ₹5,000 vehicle − ₹5,000 discount | ₹100,000.00 |
| Regular collections: ₹20,000 cash + ₹70,000 UPI | ₹90,000.00; ₹10,000.00 due |
| Outside Vanta contract and bank collection | ₹20,000.00; zero due |
| Total collections | ₹110,000.00 |
| Groceries incurred / paid | ₹35,000.00 / ₹25,000.00 |
| Wages incurred / paid | ₹15,000.00 / ₹10,000.00 |
| Transport incurred / paid cash | ₹5,000.00 / ₹5,000.00 |
| Supplier and staff outstanding | ₹10,000.00 / ₹5,000.00 |
| Owner contribution bank / withdrawal cash | ₹10,000.00 / ₹5,000.00 |
| Earned revenue / operating result | ₹120,000.00 / ₹65,000.00 |
| Closing cash / bank / total | ₹20,000.00 / ₹105,000.00 / ₹125,000.00 |

## Verification limits

The unit fixture verifies arithmetic composition only. It does not call PostgreSQL, verify transactions, compare Supabase ledger rows, prove payment idempotency, or confirm balances from an authenticated user session. It assumes both bookings are fully earned for this independent arithmetic scenario; production earned revenue remains subject to the outstanding session-allocation decision.

No synthetic hosted posting test was run. The owner reports the Phase 5 financial posting gate is false. Leave it closed until Phase 3.14 booking acceptance, Phase 4 acceptance, security checks, and a controlled synthetic posting test pass.
