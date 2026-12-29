# Monthly budgets

Budgets are owner-controlled operating plans, not transactions. The current IST month is selected by default; earlier months remain selectable. A new plan is saved as a draft and requires a separate Super Admin approval. Copying a prior month produces a new draft. Editing an approved plan creates a new draft revision; it does not silently keep the prior approval. A unique year/month constraint prevents duplicate plans.

The editor reuses active expense categories and permits an intentionally zero allocation. Category allocations may not exceed the plan total. Categories with actual spend and no allocation remain visible as unbudgeted. Approval and changes require an active owner with AAL2 MFA. Revision snapshots preserve the plan, allocations, actor, time and reason. No budget operation creates or changes a booking, expense, movement, account balance, revenue or profit.

The budget page shows planned, incurred, paid, pending, remaining, overspending and utilization separately. Settlement changes only paid/pending figures. Actual cash remains on Finance and is not presented as budget remaining. Missing plan and a zero-value plan are separate states.

Alerts are evaluated for the overall plan and positive category allocations at 80%, 90%, 100% and above 100%. A single logical row per budget revision/scope/threshold prevents repeats. If one check crosses multiple levels, the owner receives one consolidated notification at the highest new level. Alerts do not block legitimate expenses. A new budget revision begins a new alert history scope.

Phase 8 SQL and authenticated owner budget operations still need hosted verification. Local pages do not prove hosted RLS or RPC behavior.
