# Shared Component Library

Shared components live in `src/components/`. They compose Carbon components only where shared behavior or consistent layout justifies a wrapper.

| Component | Responsibility |
|---|---|
| `AppShell` | Header, responsive side navigation and content landmark |
| `AppHeader` | Application identity, route context and search, authorized Create actions, notification centre, theme and profile menus |
| `AppSidebar` | Eight role-filtered primary modules, active deep-route state, one open group and compact Carbon rail/drawer behavior |
| `PageHeader` | Breadcrumbs, page title, description and optional actions |
| `PageContainer` | Shared Carbon Grid content spacing |
| `SummaryTile` | Dashboard metric label/value and accessible definition toggle |
| `FinancialAmount` | Indian INR display only; no arithmetic |
| `StatusTag` | Consistent Carbon status tag |
| `EmptyState`, `LoadingState`, `ErrorState` | Accessible route/data states |
| `ConfirmationModal` | Confirm potentially destructive session removal with Carbon Modal |
| `ResponsiveDataTable` | Carbon table on wide layouts and labeled cards on narrow layouts |
| `SearchToolbar` | Carbon search/filter row |
| `FormSection` | Consistent heading and grouping for form controls |
| `NetworkStatus` | Live online/offline announcement |
| `DraftRecoveryNotification` | Restore/discard/error state for the safe local draft |
| `GlobalRouteSearch` | Permission-filtered search across registered module and settings destinations |
| `QuickCreateMenu` | Permission-filtered links to existing creation/payment forms |
| `FinanceModuleNavigation` | Compact primary Finance destinations plus a Carbon More menu |
| `MobileBottomNavigation` | Home, Bookings, Create, Finance and More controls with role-filtered destinations |
| `PageActionsMenu` | One primary page action with secondary actions in a Carbon overflow menu |
| `PerformanceChart` | Carbon monthly revenue/expense visualization with exact textual values |
| `SettingsDirectory` | Searchable, permission-filtered compact settings rows |

Feature-specific session editors remain in `src/features/bookings/` to avoid turning the shared library into a domain layer.

The navigation architecture and legacy route mapping are documented in `docs/navigation-architecture.md`. This list describes shared UI responsibilities; it does not claim every authenticated route or interaction has passed browser acceptance.
## Shared UI audit components (28 December 2026)

- `PreservedForm` keeps uncontrolled action inputs after React automatic resets. An explicit reset control still permits a reset; route changes and component-controlled clearing keep their existing behavior.
- `useSafeActionState` converts transport failures into a recoverable state while preserving Next.js redirect/not-found control flow. Callers keep their existing server action and validation contracts.
- `FormSafety` tracks dirty form/modal input in the current document, warns before leaving, and observes displayed success before clearing a form marker. It does not store private values locally.
- `FilterPanel` uses Carbon Accordion, opens on larger screens and collapses advanced controls on mobile. Its children remain mounted, retaining selected values across viewport changes.
- `DashboardPeriodFilter` and `ReportPeriodFilter` group labels and GET controls using the shared responsive grid. The dashboard includes an explicitly selected historical year in its available options.
- `MobileBottomNavigation` keeps five equal cells and opens Carbon Create/More action sheets. Destination permissions still come from the existing registry. Escape/outside/selection close the relevant surface, and launcher focus is restored.
- `BudgetHistoryTable` and report tables use `ResponsiveDataTable`. Container-based cards preserve readable fields and actions when sidebar/page geometry leaves insufficient table space.

`src/styles/responsive-audit.scss` is loaded after the existing Carbon/global/application styles. It defines bounded controls, zero-minimum tracks, balanced Carbon column gutters, responsive menu rows, readable feedback, scrollable modal bodies and compact shell geometry. Layout tests exercise actual components with synthetic data; [the verification matrix](ui-audit/verification-matrix.md) separates those results from actual protected-page acceptance.
