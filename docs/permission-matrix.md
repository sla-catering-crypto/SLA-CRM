# Phase 9 role template matrix

`✓` means the migration's default role template grants that permission. `—` means default denied. Individual grants/denials can alter eligible permissions, except owner-only entries. Record-scope and feature gates still apply.

| Module | Permission | Super Admin | Admin | Accountant | Staff |
|---|---|---:|---:|---:|---:|
| Workspace | Open workspace | ✓ | ✓ | ✓ | ✓ |
| Dashboard | Role dashboard | ✓ | ✓ | ✓ | ✓ |
| Dashboard | Financial summary | ✓ | — | ✓ | — |
| Customers | View | ✓ | ✓ | ✓ | — |
| Customers | Create / update | ✓ | ✓ | — | — |
| Customers | Archive | ✓ | — | — | — |
| Bookings | View business bookings | ✓ | ✓ | ✓ | — |
| Bookings | View explicitly assigned | ✓ | — | — | ✓ |
| Bookings | Create / update / confirm / cancel / complete | ✓ | ✓ | — | — |
| Outside Vanta | View / create / update | ✓ | ✓ | View | — |
| Calendar | Business calendar | ✓ | ✓ | ✓ | — |
| Calendar | Assigned dates | ✓ | — | — | ✓ |
| Staff | General staff records | ✓ | — | ✓ | — |
| Staff | Own assignment / assign / edit | ✓ | ✓ | — | Own assignment only |
| Wages | Authorized wage view / pay | ✓ | — | ✓ | — |
| Wages | Own linked wage | ✓ | — | — | Individual grant only |
| Payments | View / record | ✓ | ✓ | ✓ | — |
| Payments | Refund | ✓ | — | ✓ | — |
| Payments | Reverse | Owner only | — | — | — |
| Expenses | View / submit / edit / approve | ✓ | Submit | ✓ | — |
| Suppliers | View / manage | ✓ | — | ✓ | — |
| Finance | View / accounts / reconcile | ✓ | — | ✓ | — |
| Finance | Owner transactions | Owner only | — | — | — |
| Budgets | View | ✓ | — | ✓ | — |
| Budgets | Manage | Owner only | — | — | — |
| Reports | View / financial / export | ✓ | — | ✓ | — |
| Documents | View / generate / share | ✓ | ✓ | ✓ | Assigned only |
| Users | Manage profiles | Owner only | — | — | — |
| Roles | Manage role templates | Owner only | — | — | — |
| Audit | View | Owner only | — | — | — |
| Business settings | Business / policy / security | Owner only | — | — | — |
| Backup | Manage | Owner only | — | — | — |
| Profile | Edit own non-security details | ✓ | ✓ | ✓ | ✓ |
| Notifications | Own notifications | ✓ | ✓ | ✓ | ✓ |

The database registry is authoritative. The detailed data-access matrix is not equivalent to production workflow completion: booking/payment/wage/finance writes still use legacy owner-only database checks pending the per-operation role migration and hosted tests.
