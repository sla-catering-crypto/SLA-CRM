# Calendar

Phase 7 calendar pages read owner-authorized booking sessions from Supabase. A booking remains one record; each meal session renders as an individual calendar entry. Dates are grouped in `Asia/Kolkata` and labels use `DD-MM-YYYY` and 12-hour time.

The calendar supports month, week, day and agenda views, date selection, period navigation, booking type and status filters, session detail actions, Google Maps lookup, phone links and WhatsApp composition. Overnight sessions are included on every date they intersect. Event detail links return to the shared booking and its session anchors.

Overlapping session intervals and overlapping assignments with a matching mobile number are displayed in red. Multiple bookings on one date produce an informational notice and do not block confirmation. A draft with an actual overlap must be saved, reviewed and acknowledged by the active owner with a reason. Migration 016 stores the acknowledgement against a hash of the current overlap set; changing the schedule invalidates it. The confirmation RPC remains the final authority.

Migration and RLS status:

- Local SQL is in `supabase/migrations/20261227001600_016_calendar_and_documents.sql`.
- Read-only hosted checks are in `supabase/manual/verify_phase7.sql`.
- Neither script has been run against hosted Supabase from this workspace.
- No Phase 4 or Phase 5 posting gate is changed by Phase 7.

Owner verification is still required for hosted RLS reads, conflict acknowledgement and confirmation behavior.
