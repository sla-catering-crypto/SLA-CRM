# Shared Component Library

Shared components live in `src/components/`. They compose Carbon components only where shared behavior or consistent layout justifies a wrapper.

| Component | Responsibility |
|---|---|
| `AppShell` | Header, responsive side navigation and content landmark |
| `AppHeader` | Application identity, mobile navigation toggle, theme switch and synthetic profile |
| `AppSidebar` | Visible core navigation and hidden future navigation configuration |
| `PageHeader` | Breadcrumbs, page title, description and optional actions |
| `PageContainer` | Shared Carbon Grid content spacing |
| `SummaryTile` | Dashboard metric label/value and demonstration marker |
| `FinancialAmount` | Indian INR display only; no arithmetic |
| `StatusTag` | Consistent Carbon status tag |
| `EmptyState`, `LoadingState`, `ErrorState` | Accessible route/data states |
| `ConfirmationModal` | Confirm potentially destructive session removal with Carbon Modal |
| `ResponsiveDataTable` | Carbon table on wide layouts and labeled cards on narrow layouts |
| `SearchToolbar` | Carbon search/filter row |
| `FormSection` | Consistent heading and grouping for form controls |
| `NetworkStatus` | Live online/offline announcement |
| `DraftRecoveryNotification` | Restore/discard/error state for the safe local draft |

Feature-specific session editors remain in `src/features/bookings/` to avoid turning the shared library into a domain layer.
