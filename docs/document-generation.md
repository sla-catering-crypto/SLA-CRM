# Customer documents

Quotation, booking confirmation and payment receipt PDFs are rendered on the Node.js server with `@react-pdf/renderer`. The A4 templates embed the local Noto Sans Telugu font and use the official project logo at `public/assets/logo.jpeg`. Multi-page layout and page numbering are supported.

Business identity is read from `public.business_settings`. Migration 016 adds owner/contact/logo fields while leaving quotation validity and customer terms unset unless the owner configures them. No validity period or legal term is invented. Customer PDFs do not include staff pay, supplier costs, margins or internal notes. Session prices, subtotal, shared charges, discounts and saved total are shown as customer-facing amounts; estimates are clearly marked.

Receipt generation accepts only an existing posted customer advance, payment or refund from the same booking/customer. It reads transaction history and payment metadata, masks references, calculates balance context from ledger records and never inserts a movement. A unique transaction index makes receipt issuance idempotent for one posted transaction. Issued snapshots are immutable; ready documents cannot be updated or deleted through authenticated direct table access.

PDF bytes persist in the private `sla-private-documents` Supabase Storage bucket. Owner-scoped server routes stream previews/downloads with `private, no-store` headers. The browser may share the file through native share when supported; otherwise it asks the user to attach the download manually. It does not expose a public document URL.

Migration 016 and the read-only verifier are prepared but not installed in hosted Supabase. See `docs/phase-7-acceptance.md` for manual installation checks and remaining hosted verification.
