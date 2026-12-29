# Responsive UI screenshot evidence

All images contain synthetic component data. They are not authenticated hosted-page screenshots.

The before images were captured during the initial isolated-component audit, before the current shared responsive repairs. The after images use the same isolated component, theme and width. Shell images show the final real AppShell around those components. A shell image should not be treated as a pixel-for-pixel comparison with an isolated baseline.

| Component | Theme | Width | Before | After | With shell |
|---|---|---|---|---|---|
| booking | g100 | 768 | [Before](before/booking-g100-768.png) | [After](after/booking-g100-768.png) | [Shell](shell/booking-g100-768.png) |
| outsideVanta | g10 | 390 | [Before](before/outsideVanta-g10-390.png) | [After](after/outsideVanta-g10-390.png) | [Shell](shell/outsideVanta-g10-390.png) |
| expense | g10 | 390 | [Before](before/expense-g10-390.png) | [After](after/expense-g10-390.png) | [Shell](shell/expense-g10-390.png) |
| users | g10 | 390 | [Before](before/users-g10-390.png) | [After](after/users-g10-390.png) | [Shell](shell/users-g10-390.png) |
| financeFilters | g100 | 1366 | [Before](before/financeFilters-g100-1366.png) | [After](after/financeFilters-g100-1366.png) | [Shell](shell/financeFilters-g100-1366.png) |
| paymentAccounts | g10 | 390 | [Before](before/paymentAccounts-g10-390.png) | [After](after/paymentAccounts-g10-390.png) | [Shell](shell/paymentAccounts-g10-390.png) |
| bills | g100 | 390 | [Before](before/bills-g100-390.png) | [After](after/bills-g100-390.png) | [Shell](shell/bills-g100-390.png) |
| budget | g10 | 390 | [Before](before/budget-g10-390.png) | [After](after/budget-g10-390.png) | [Shell](shell/budget-g10-390.png) |
| policy | g100 | 390 | [Before](before/policy-g100-390.png) | [After](after/policy-g100-390.png) | [Shell](shell/policy-g100-390.png) |
| userProfile | g100 | 1366 | [Before](before/userProfile-g100-1366.png) | [After](after/userProfile-g100-1366.png) | [Shell](shell/userProfile-g100-1366.png) |

The complete generated screenshot collection is ignored under .ui-audit/screenshots. Representative screenshots receive manual visual review; all 63 component states receive automated layout, label and overflow checks. The verification matrix explicitly lists protected pages requiring actual owner-session verification.

Recreate final evidence with the fixture server running: node scripts/capture-ui-evidence.mjs.
