# Customer Management

Customer records live in `public.customers` with an immutable readable `SLA-C-######` code, original phone formatting, normalized ten-digit Indian mobile, optional alternate phone/address/notes, optimistic revision, creator and archive timestamp. Phone numbers are not unique. The server normalizes `+91` and ten-digit inputs, and the directory suggests possible existing customers by matching phone digits.

The `/customers` directory supports name/mobile/code search, server-side sorting and pagination. New/edit forms use the audited `save_customer` RPC. Archive uses a revision check and is rejected while a customer has a draft, confirmed or in-progress booking. Detail pages link to call, WhatsApp and Google Maps after URL construction; no message is sent automatically.

Booking details show exact collections, outstanding balances and customer credit from posted movements. The dashboard shows those same totals when the hosted Phase 3.12 schema and owner read policies are available. Reads and mutations require the active AAL2 Super Admin through both the Next.js server action and SQL. Session-earned revenue remains gated on the owner’s shared-charge and discount allocation decision.
