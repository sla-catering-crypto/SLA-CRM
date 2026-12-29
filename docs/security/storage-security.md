# Storage and Document Security Review

## Buckets

| Bucket | Contents | Local access design |
|---|---|---|
| `payment-artifacts` | UPI QR images and payment proof images | Private. Random owner-prefixed object paths; active owner/AAL2 upload; signature-validated PNG/JPEG/WebP; 5 MiB file cap. |
| `sla-private-bills` | Supplier/expense bill images and PDFs | Private. Random owner/expense-prefixed paths; active owner/AAL2; signature validation; 10 MiB file cap; five-attachment limit and replacement history. |
| `sla-private-documents` | Generated customer documents and approved snapshots | Private. Owner folder paths; owner-authorized PDF preview/download; no-store responses. |

## Phase 13 improvements

- Upload/document POSTs reject a mismatched browser Origin before processing. Multipart parsing is capped at file size plus 64 KiB of framing; JSON document issuance is capped at 16 KiB. Files are not sent to third-party scanning services.
- The backup job now enumerates every bucket Supabase reports as private and encrypts all recursive object downloads in manifest format 2. The verifier remains compatible with format 1.
- Same-origin PDF previews remain frameable under `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`; other origins cannot frame the application.

## Not verified

No hosted bucket state, non-owner denial, signed-link expiry, attachment replacement, orphan cleanup schedule or full object restore was tested. The cleanup Edge Function is not deployed/scheduled. Backup script improvement does not count as an executed backup. The owner must compare the hosted bucket/policy catalog and test direct anonymous/non-owner Storage requests with synthetic files.
