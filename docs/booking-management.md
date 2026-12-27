# Booking Management

One booking references one customer and owns shared venue/vehicle/additional-charge/discount details. Each `booking_sessions` row owns its time, meal, venue override, counts, pricing mode, tax/pricing snapshot and completion state. Menus are separate session-owned rows; duplication writes independent records.

The current `/bookings/new` and `/bookings/[id]/edit` flows save drafts only. The server validates customer/mobile, function/location, session timing and pricing fields, then calls `save_booking_draft`. SQL rechecks the active owner, claims an idempotency key, checks the draft revision, and atomically saves customer, booking, sessions and menu rows. Session timestamps are converted from local IST input to explicit `+05:30` offsets. Existing confirmed-session overlaps are returned as warnings.

The current route set is `/bookings`, `/bookings/new`, `/bookings/[id]` and `/bookings/[id]/edit`. Booking confirmation, cancellation, rescheduling and completion are disabled until policy and hosted verification gates are cleared. Past sessions are never auto-completed.

Draft calculation snapshots are pre-tax estimates with tax status `not_assessed`; they are not approved quotes or posted balances.
