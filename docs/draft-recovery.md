# Safe Draft Recovery

## Phase 1 isolation

Drafts are opt-in and stored in IndexedDB only for the synthetic Phase 1 identity. Production draft persistence and restoration are disabled because Phase 2 authentication and identity isolation do not exist yet. No auth credentials or access tokens enter this adapter.

## Persisted session fields

- Meal type
- Session date
- Start time
- End time
- Expected plates
- Billable plates

The serializer constructs a new allowlisted object rather than copying form values. Booking/customer names, phone, venue, notes, menu rows, rates/fixed fees, payments, staff and attachments are never serialized. Draft metadata includes identity key, schema version, save time and 24-hour expiry.

## Lifecycle

1. The user opts in on the booking form for the trusted demo device.
2. Form changes schedule a debounced IndexedDB write containing safe fields only.
3. On form open, only a well-formed, unexpired record for the same synthetic identity can be offered for restoration.
4. Restore hydrates only session-safe fields; sensitive fields remain blank and the form warns the user to re-enter them.
5. Discard deletes the local record. Storage denial, malformed records and stale versions produce a visible state and do not crash the form.

Phase 2 must replace the synthetic identity with an authenticated, server-verified user ID before enabling this behavior for real accounts. Logout purge and cross-account tests belong to that integration.
