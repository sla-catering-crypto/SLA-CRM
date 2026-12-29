# Staff identity and event scope

Phase 4 daily `booking_staff` records remain independent from CRM accounts. Creating an event worker never creates a login. The Phase 9 profile editor offers a Super Admin-only manual link to one specific worker assignment after explicit identity confirmation.

The candidate list is only a review aid. It shows event/date/role and a masked mobile hint, but does not compare names or phones to a profile and never creates a link automatically. The admin must select one worker record, confirm independent verification and record the method/reason. The database requires an active Staff profile and writes an audit event.

`get_my_staff_dashboard()` returns only rows joined through an active verified link for `auth.uid()`. It returns event code, date, approved venue, event function, assigned session/menu information, worker responsibility and assignment status. Salary is null unless the profile has an explicit `wages.view_own` override. It does not return customer contacts, other workers or whole-company finance.

Revoking the link sets `revoked_at`. It does not delete the link, assignment, expense, wage payment or audit history. Historical records can be linked only after the owner manually verifies that specific record; mobile or name equality alone never authorizes a link.

Hosted Staff A/B isolation and the no-auto-link requirement remain unverified until synthetic profiles and synthetic assignments are created in an approved hosted test window.
