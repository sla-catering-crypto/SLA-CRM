# Export management

CSV and XLSX downloads are owner-guarded Route Handler responses. Available datasets include customers, bookings, Outside Vanta, customer payments, staff payments, supplier purchases, expenses, outstanding balances, event profitability, monthly summaries and transaction history. Selected inclusive dates are validated and reused by the report read model.

CSV uses UTF-8 with a BOM, quoted fields, doubled embedded quotes and formula-prefix protection for spreadsheet applications. XLSX is a server-built Office Open XML workbook with a styled header, frozen header row, filters and bounded column widths. Workbook values are inline strings; no formulas or external relationships are emitted. Monetary columns remain exact INR decimal strings to avoid spreadsheet precision loss. Dates use `DD-MM-YYYY`. Exports omit private object paths, authentication data and full bank information. Customer exports include the customer mobile because it is needed to identify the owner-visible customer record; they omit the address.

Core report PDFs are generated as temporary owner-authenticated downloads and are not recorded as financial transactions.

Unit tests cover custom date validation, range presets, CSV escaping, formula injection protection, UTF-8 output and XLSX archive/content generation. Hosted owner/non-owner download tests, Excel/LibreOffice open checks, large export profiling and authenticated responsive review remain pending.
