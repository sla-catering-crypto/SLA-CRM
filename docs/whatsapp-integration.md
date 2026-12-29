# WhatsApp integration

The CRM creates a prefilled `wa.me` link only after an owner opens the message composer. It never sends automatically and does not use the paid WhatsApp Business API.

The Carbon composer supports English and Telugu, all Phase 7 message types, preview and editing. It normalizes Indian mobile numbers to country code 91 and disables the open action for invalid numbers. Templates cover greeting, quotation, booking confirmation, location, timing, payment reminder, payment acknowledgement, thank-you and Google review. Multi-session booking messages use a date range rather than presenting one session date as the whole event.

PDF links are not placed in WhatsApp messages. The composer tells the owner to download and attach the private PDF manually, or the owner can use native device file sharing when the browser supports it.

Unit coverage checks number normalization, text encoding and manual URL construction. No message has been sent during testing.
