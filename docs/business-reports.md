# Business reports

Report routes are `/reports`, `/reports/events`, `/reports/monthly`, `/reports/customers`, `/reports/expenses`, `/reports/staff`, `/reports/outstanding` and `/reports/cash-flow`. All pages require an active owner session and use India business date boundaries.

Date presets cover today, yesterday, current and previous week, month and year, plus custom ranges. Financial headline measures come from `loadFinanceSnapshot` in the Phase 5 finance read model. The report does not create a second total formula. Event service charge and allocated costs are presented as provisional because booking-level shared charges and discounts still lack an approved session allocation. Expense components are attributed only when actual expense allocations are available.

Overview charts use Carbon Charts and authorized ledger/session data. Tooltips display INR for money charts, count charts show counts, and each chart has an expandable data table. Chart history is read from the finance read model for up to 12 months. Unavailable history displays an error state rather than synthetic values.

Customer receivables, credits, supplier payables and staff payables remain separate. The installed read model does not expose pending refund requests; the report marks them unavailable instead of assuming that posted refunds are pending.

Hosted parity and access isolation have not been verified for migration 016. All remaining database evidence is listed in `docs/phase-7-acceptance.md`.
