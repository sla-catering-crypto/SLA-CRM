# SLA_CRM Cache Strategy

## Allowed reuse

- React `cache()` deduplicates verified identity, active-profile and permission reads inside one Server Component request only.
- Public, versioned app assets may use normal static asset caching.
- Supabase's `getClaims()` may use its supported cached JWKS for signature verification. Each request still verifies the claims; the app does not trust `getSession()` or an unverified cookie for authorization.

## Not cached

- Active profile state is read from the database per request. Deactivation is not stored in a shared cache.
- Effective permission checks are request-scoped only. No process-level or browser-stored permission cache exists.
- Financial balances, posting decisions, booking/payment status and dashboard values are not persistently cached. Mutations continue to be authorized and calculated against database state.
- Private PDFs, bill attachments, customer data, financial records, Auth cookies and Supabase responses are not placed in the service worker cache.

## Invalidation

There is no cross-request server data cache to invalidate. Existing `revalidatePath` calls remain responsible for refreshing route data after mutations. Financial mutation RPCs remain authoritative; optimistic UI feedback is not treated as a successful ledger write.

## Navigation prefetch

Automatic prefetch is disabled for data-bearing module navigation links, mobile navigation, settings destinations and finance tabs. This avoids preloading several large protected pages merely because their links are visible. Internal navigation still uses Next.js client navigation after a user activates a link.
