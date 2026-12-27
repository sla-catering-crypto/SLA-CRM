# Performance Report — Phase 6

## Results

No Lighthouse, Web Vitals, or production-like load measurements were collected in this workspace session. LCP, CLS, INP, accessibility score, and performance score are **not measured**; no target is claimed as passed.

## Source findings and changes

- The dashboard previously rescanned every movement for each booking. It now groups movements by booking once, reducing that matching step from repeated O(bookings × movements) scans to one grouping pass plus per-booking iteration.
- Dashboard wage and Outside Vanta data previously used fixed `.limit(1000)`, `.limit(2000)`, and `.limit(5000)` caps without a visible partial-data warning. These reads now page in stable ID order and surface read errors through the unavailable state.
- Some finance snapshots still read all historical movements, expenses, bookings, sessions, allocations, and attachments to compute totals and opening balances. Large datasets may make those pages slow and memory-intensive. Replace these read models with carefully tested database aggregates before production-scale usage; do not apply an unverified aggregate rewrite to financial records.

## Measurement plan

Measure an isolated staging build on 360/390 px mobile, 768 px tablet, and 1366/1920 px desktop. Record device, browser, throttling, warm/cold cache, dataset size, both Carbon themes, LCP/CLS/INP and accessibility results. Compare before and after query changes. Do not use live customer or finance records as a synthetic load fixture.
