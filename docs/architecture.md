# SLA_CRM Architecture

## Application shape

SLA_CRM is a modular monolith in one Next.js App Router application. Pages and shared layouts use Server Components by default. Interactive Carbon controls, theme state, responsive navigation, form state, network status and safe local draft recovery use Client Components at narrow boundaries. Phase 2 uses the existing Supabase Cloud project directly; Docker and local PostgreSQL are outside the approved workflow.

```mermaid
flowchart TD
    Browser[Browser: Carbon UI, theme, booking prototype] --> AppRouter[Next.js App Router]
    AppRouter --> Shell[Protected workspace shell: active owner and AAL2]
    Shell --> Features[Feature modules: dashboard, bookings, customers, finance]
    Features --> Pure[Pure validation, formatting and draft allowlist utilities]
    Features --> Services[Server actions and service layer]
    Services --> Supabase[Hosted Supabase Auth, Postgres, Storage]
```

## Phase 1 boundaries

- `src/app`: root document and nested `(workspace)` route/layout segments.
- `src/components`: shared Carbon-based shell and reusable UI states.
- `src/features/bookings`: booking form schema and interactive multi-session form.
- `src/features/drafts`: allowlist serialization and IndexedDB adapter. No server code or auth dependency.
- `src/features/dashboard`: synthetic display data and dashboard composition.
- `src/lib/format`: Indian currency, number, date and time presentation helpers.
- `src/styles`: shared Sass rules. Carbon owns component styling and theme tokens.

The dashboard and booking form still use synthetic demonstration data and do not post business records. Phase 2 adds hosted Auth clients, server authorization, owner MFA, recovery, and a business-settings mutation. The draft adapter now uses the verified Auth UUID, including in the opt-in key; it remains an explicit allowlist of non-sensitive session fields.

## Phase 2 security and data flow

- `src/proxy.ts` refreshes Supabase SSR cookies. Protected Server Components call `requireOwner`, which checks the live Auth user, an active `super_admin` profile, and AAL2 before rendering. Every protected Server Action calls the same authorization helper again.
- Login, logout, password recovery and reset use Supabase Auth. MFA enrollment and challenge verification use TOTP. Dashboard Auth settings must disable public signup; no registration route exists.
- The browser receives only the Supabase publishable key. SQL functions run with a fixed empty `search_path` and recheck owner/AAL2. RLS blocks anonymous and non-owner access. The private bill bucket has no object policies until validated Phase 5 uploads are implemented.
- Business-settings writes use one database function to update the row and append an audit entry atomically. Future financial writes will use the mutation-request key and hash in their own database transactions.
- The app reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_APP_URL` from `.env.local` locally and protected deployment environment variables in Vercel. No secret appears in tracked source.
- The hosted migration workflow and owner bootstrap are in `docs/supabase-cloud-setup.md`; backup and restoration responsibilities are in `docs/backup-recovery.md`.

## Theme flow

An inline pre-hydration initializer reads the allowlisted theme preference and system color scheme, then sets Carbon's `cds--g10`/`cds--g100` class on the document element. A Client Component owns the preference UI and storage updates. `system`, `g10`, and `g100` are the only values. If storage is unavailable, the preference stays in memory and system mode follows `prefers-color-scheme`.

## Draft flow

Only `mealType`, `date`, `startTime`, `endTime`, `expectedPlates`, and `billablePlates` for each session cross the IndexedDB boundary. Customer identity/contact, venue, pricing, notes, menus and all other fields are excluded by an explicit serializer. A versioned envelope expires after 24 hours. Malformed, unsupported, expired, or wrong-identity data is discarded. Storage errors are surfaced in the UI. No service worker or financial write queue is introduced.

## Phase 1 route and UI structure

- The `(workspace)` route group provides the shared Carbon shell, sidebar, page spacing and route loading state.
- `src/features/dashboard` contains explicitly synthetic summary and table data; it performs no business calculations.
- `src/features/bookings` owns the UI-only one-booking-to-many-sessions prototype, Zod schema and React Hook Form state.
- `src/components/page-layout.tsx` owns shared page, summary, state and form-section components; specialized shell, table, search, amount and modal components have focused files.
- `src/lib/format` formats INR without floating-point arithmetic and renders Indian date/time values in the Asia/Kolkata timezone.
