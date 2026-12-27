# Outside Vanta

Phase 4 extends the existing booking workflow. An Outside Vanta event is a shared `bookings` row with `booking_type = 'outside_vanta'`; meals stay in `booking_sessions`, menu rows stay in `booking_menu_items`, customer payments stay in `money_movements`, and staff costs remain owner-only.

## Routes

- `/outside-vanta` — searchable and filterable event directory with dates, customer balance, staff count, customer charge, and internal staff cost.
- `/outside-vanta/new` — shared booking form with cooking location, ingredient supplier, instructions, meal sessions, charges, payment details, and daily staff rows.
- `/outside-vanta/[id]` — event details, meal sessions, customer payments, staff commitments and settlements, and separate customer/internal summaries.
- `/outside-vanta/[id]/edit` — draft event editor.
- `/outside-vanta/staff-payments` — owner-only wage register across regular and Outside Vanta bookings.

Regular bookings use the same staff editor. Worker-day assignments are never Auth profiles.

## Booking and financial behavior

Draft event and staff data use the shared booking RPC wrapped by Phase 4 functions. Customer charges use the approved Phase 3 session fixed-fee or per-plate calculation and shared vehicle/additional/discount rules. No GST rate is introduced. An optional advance and later customer collections use the existing Phase 3 ledger.

Agreed wages appear in the internal summary, never in customer-facing booking data. Wages are commitments until an owner confirms work or an earned obligation. Only then does one linked expense become incurred. Customer balance, staff payable, and account cash/bank balance are presented as distinct values. Contribution stays provisional while direct costs or eligible earned revenue remain incomplete.

## Hosted availability

The new migration and SQL Editor scripts are local artifacts. No hosted migration, gate change, or synthetic booking has been performed by this workspace. The Phase 4 financial posting gate stays false until Phase 3.14 hosted owner acceptance is verified. Draft edit and read paths are implemented locally; hosted use depends on the migration, RLS, Auth/MFA, and owner verification.
