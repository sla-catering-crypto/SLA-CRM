# Staff Management

Staff in Phase 4 means a daily worker assignment for a booking, not a permanent employee profile. Saving a worker row never creates a Supabase Auth account.

## Assignment fields

Each `booking_staff` record stores the booking, worker name, optional phone, work role, work date, agreed salary, notes, status, actor, timestamps, and revision. `booking_staff_sessions` links the worker-day to one or more sessions in the same booking. Database foreign keys enforce booking ownership. The work date must match the linked session date in Asia/Kolkata. Duplicate worker identities on the same booking and date are rejected by a unique constraint; the UI also warns before submission.

Suggested roles include Head Cook, Assistant Cook, Helper, Serving Staff, Cleaning Staff, Supervisor, Driver, and a custom role. One worker-day salary is counted once even when several sessions are linked. A separate date is a separate assignment and salary.

## Editing and removal

Planned assignments can be edited or removed while the booking remains a draft. The form submits the complete staff array through the owner RPC, so saved rows and meal links are loaded before edits. If Phase 4 staff rows cannot be loaded after the schema is installed, the form disables save and confirmation to avoid unintentionally dropping worker links.

Once a wage is incurred, the assignment cannot be replaced or deleted through draft synchronization. A salary change uses the audited adjustment dialog and reason. A salary may not be reduced below net valid payments; reverse any excess payment first. Event cancellation does not erase earned worker wages.

## Access

RLS protects staff and wage records. Authenticated direct writes are revoked. Owner/MFA protected functions perform assignment and payment changes. Staff information is not rendered in customer-facing receipts or booking documents.

## Verification state

The Phase 4 migration is prepared but not applied to hosted Supabase. RLS and owner isolation remain unverified against the hosted project.
