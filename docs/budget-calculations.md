# Budget calculations

Amounts remain PostgreSQL `numeric(16,2)` and JavaScript `decimal.js` values. The RPC validates the original decimal text before casting to scale 2; browser formatting is not authoritative.

```text
allocated = sum(category allocations)
unallocated planned = total budget - allocated
actual = sum eligible net incurred operating expenses in the business month
paid = net linked supplier and staff wage settlements for those expenses
pending = max(actual - paid, 0)
remaining = total budget - actual
overspending = max(actual - total budget, 0)
utilization = actual / total budget * 100, only when total budget > 0
```

Purchases use purchase date, worker wages use work date, and other operating overhead uses incurred date. Reversed expenses and assets are excluded. Supplier/staff payment movements do not add budget consumption; their linked reversals adjust paid only. Customer refunds, owner contributions/withdrawals and internal transfers are not operating expenses. The expense row is counted once even when it has multiple allocations or settlements.

For the required fixtures: INR 1,00,000 with INR 75,000 incurred leaves INR 25,000 at 75%; INR 80,000 is the warning threshold; INR 90,000 is critical; INR 1,00,000 is exhausted; INR 1,15,000 leaves -INR 15,000 and shows INR 15,000 overspending at 115%. A zero budget with positive spend reports unbudgeted spend and no infinite percentage. With no plan, actual eligible expense remains visible and the label is **Budget not configured**.

This is budget timing, not profitability or cash-flow recognition. Profitability keeps the approved service-date matching rules, while cash flow uses settlement dates.
