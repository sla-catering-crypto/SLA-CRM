# Design System

## Carbon setup

- Carbon React v11 component package, Carbon icons and Carbon Charts are pinned in `package.json`.
- `src/app/globals.scss` loads Carbon's Sass entrypoint and configures its documented IBM Plex CDN resolver. `src/styles/` holds application Sass.
- Carbon Gray 10 is the default; Gray 100 is selected through Carbon's `cds--g100` theme class. Theme choice supports system, light and dark modes.
- Use Carbon Grid, spacing, type and color tokens. Do not add a second component framework or utility CSS framework.
- Keep custom CSS for shell layout, responsive behavior, and gaps that Carbon components do not cover.

## Accessibility and interaction

Use Carbon's native labels, keyboard behavior, focus styles, modal, notification, tag and form components. Keep route headings unique, surface validation next to its control, honor reduced-motion preferences, and test layouts at the Phase 1 viewport matrix.
