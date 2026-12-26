# Design System

## Carbon setup

- Carbon React v11 component package, Carbon icons and Carbon Charts are pinned in `package.json`.
- `src/app/globals.scss` loads Carbon's Sass entrypoint and configures its documented IBM Plex CDN resolver. `src/styles/` holds application Sass.
- Carbon Gray 10 is the default; Gray 100 is selected through Carbon's `cds--g100` theme class. Theme choice supports system, light and dark modes.
- Use Carbon Grid, spacing, type and color tokens. Do not add a second component framework or utility CSS framework.
- Keep custom CSS for shell layout, responsive behavior, and gaps that Carbon components do not cover.

## Accessibility and interaction

Use Carbon's native labels, keyboard behavior, focus styles, modal, notification, tag and form components. Keep route headings unique, surface validation next to its control, honor reduced-motion preferences, and test layouts at the Phase 1 viewport matrix.

## Phase 1.10 responsive layout

- The fixed Carbon header is 48px high. At 1056px and above, the persistent side navigation occupies 256px expanded or 48px as an icon rail. The main content offset follows that width. Below 1056px, the side navigation becomes a 256px overlay drawer with no reserved content margin.
- The compact drawer uses Carbon's overlay, focus stays in navigation while open, the page and non-menu header controls become inert, and focus returns to the menu button on close. Collapsed desktop links retain accessible labels and native title tooltips.
- Page padding uses Carbon spacing tokens: 16px mobile, 24px tablet and 32px desktop. Section gaps are 24px, 32px and 40px respectively. Tile gaps are 16px on mobile/tablet and 24px on desktop. Tiles use `--cds-layer-01` and Carbon type styles.
- The summary uses container queries against *available content width* plus a 1056px media gate. It shows one column when narrow, two in tablet widths and three only when the content region can fit them. The Carbon page grid's nested column gutters are removed at the content column to avoid double padding.
- Desktop records use Carbon DataTable with scoped monetary alignment and a contained scroll region. Below 672px, records become cards with expandable details. Booking fields switch from two columns to one below 672px.
- Next.js 16 provides `width=device-width, initial-scale=1` by default; no custom viewport export or scale workaround is needed. Carbon Sass is loaded by the root layout through `globals.scss`, followed by application styles.
