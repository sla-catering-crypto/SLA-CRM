# Phase 12 Navigation Architecture

## Primary modules

The Carbon sidebar is rendered from the single registry in `src/lib/navigation/registry.ts`. It contains exactly eight primary module groups. Leaf destinations remain separate from the count of primary modules.

| Primary module | Representative destinations | Legacy route behavior |
|---|---|---|
| Dashboard | `/` | Existing dashboard route is unchanged. |
| Customers | `/customers`, `/customers/new` | Customer detail and edit routes remain under `/customers/[id]`. |
| Bookings | `/bookings`, `/bookings/new`, `/outside-vanta`, `/calendar` | Existing regular, Outside Vanta, calendar and dynamic booking routes remain unchanged. |
| Staff | `/outside-vanta/staff-payments` | Existing worker assignments remain on event forms; wage and payment history routes remain available. |
| Finance | `/finance`, `/finance/expenses`, `/finance/transactions`, `/finance/accounts`, `/finance/outstanding`, `/budgets` | Customer payments, bills, suppliers, allocations, owner transactions, monthly summary, period closing and payment accounts are in Finance More. |
| Reports | `/reports` and report destinations | Existing report deep links and export endpoints are unchanged. |
| Documents | `/documents`, `/documents/quotations`, `/documents/confirmations`, `/documents/receipts` | Existing document view and download URLs remain unchanged. |
| Settings | `/settings` | Settings opens the searchable directory; profile, team, policy, session, device, notification and system URLs remain available. |

Before this redesign, the owner sidebar exposed 23 flat links and two long Finance submenus; several major routes were hidden behind a `visible: false` configuration. It now has exactly eight primary module groups, with child links and secondary Finance tools kept under the appropriate module. The baseline repository contains 63 page routes under the workspace route group, including dynamic detail/edit routes. The Phase 12 implementation adds no route rename. A count of page files is not a count of sidebar destinations.

## Navigation layers

- `primaryNavigation` describes the eight sidebar groups and their child links.
- `financeSecondaryDestinations` supplies secondary Finance tools without a long sidebar.
- `settingsDestinations` supplies searchable settings rows, including the existing notification centre.
- `quickCreateDestinations` points to existing forms and actions. The quotation entry opens the existing booking draft form with quotation intent; it does not create or post a quotation on its own.
- `canSeeDestination` applies the current role and effective permission code before links are shown. Existing server-side page and action guards remain authoritative.
- `destinationForPath` selects the most specific allowed route for the header context on nested/deep routes.

The desktop sidebar persists its expanded/rail choice per authenticated identity. One Carbon sidebar group is expanded at a time, and Settings is placed at the bottom. On compact widths the sidebar is an overlay drawer and the bottom navigation exposes Home, Bookings, Create, Finance and More. The app shell hides the bottom bar when the virtual keyboard opens and applies safe-area padding.

## Before and after grouping

| Existing route family | Phase 12 location |
|---|---|
| Customer directory, new, detail and edit | Customers |
| Regular booking list, draft, detail and edit; Outside Vanta list, create, detail, edit, staff payments; calendar | Bookings, with Staff linking to wage work |
| Expenses, purchases, suppliers, bills, payments, staff payments, accounts, outstanding, transactions, owner transactions, monthly summary, budgets, allocations and periods | Finance primary sections and Finance More |
| Monthly, event, customer, staff, expense, cash-flow and outstanding reports | Reports |
| Quotations, confirmations, receipts and generated document views | Documents |
| Policies, payment accounts, user management, invitations, roles, profile, sessions, activity logs, notifications, devices, PWA install, recycle bin and system information | Settings directory or profile/notification controls |

The registry is a navigation presentation map, not an authorization replacement. The directory intentionally lists only destinations that already exist; it does not add dead rows for unimplemented import, expense-category, document-preference or backup-management pages. Existing unsupported functionality remains an open product gap.
