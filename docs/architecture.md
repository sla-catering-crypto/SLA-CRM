# SLA_CRM Architecture

## Application shape

SLA_CRM is a modular monolith in one Next.js App Router application. Pages and shared layouts use Server Components by default. Interactive Carbon controls, theme state, responsive navigation, form state, network status and safe local draft recovery use Client Components at narrow boundaries.

```mermaid
flowchart TD
    Browser[Browser: Carbon UI, theme, booking prototype] --> AppRouter[Next.js App Router]
    AppRouter --> Shell[Protected workspace shell (auth arrives in P2)]
    Shell --> Features[Feature modules: dashboard, bookings, customers, finance]
    Features --> Pure[Pure validation, formatting and draft allowlist utilities]
    Features -. P2 .-> Services[Server actions and service layer]
    Services -. P2 .-> Supabase[Supabase Auth, Postgres, Storage]
```

## Phase 1 boundaries

- `src/app`: root document and nested `(workspace)` route/layout segments.
- `src/components`: shared Carbon-based shell and reusable UI states.
- `src/features/bookings`: booking form schema and interactive multi-session form.
- `src/features/drafts`: allowlist serialization and IndexedDB adapter. No server code or auth dependency.
- `src/features/dashboard`: synthetic display data and dashboard composition.
- `src/lib/format`: Indian currency, number, date and time presentation helpers.
- `src/styles`: shared Sass rules. Carbon owns component styling and theme tokens.

Phase 1 has no database, auth session, server action, financial calculation or real business record. Dashboard figures and profile identity are explicitly synthetic. The booking screen does not submit data. The draft adapter accepts a caller-supplied identity key and Phase 1 uses a fixed synthetic identity. Draft persistence is enabled only in development and disabled in production until a later authenticated identity integration is supplied.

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
