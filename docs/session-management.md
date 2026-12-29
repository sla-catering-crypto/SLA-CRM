# Session management

Login and invitation acceptance use the Supabase SSR cookie session. Protected requests fetch the current Auth identity and active database profile; permission checks read the live database registry rather than JWT role metadata. Owner-only actions additionally require AAL2.

Logout requests Supabase global sign-out and clears the current account's safe draft and push subscription on a best-effort basis. The PWA caches only public shell assets. Private pages, financial records, tokens and bill attachments are not service-worker cached.

Profile deactivation immediately makes database guards and RLS checks deny protected application requests and disables push subscriptions. With the server-only secret key configured, the app also asks Supabase Auth to place a long ban on that account. A ban prevents new sign-ins but does not itself revoke already-issued stateless access JWTs. Those requests remain blocked because every protected app/DB operation checks the live active profile. The app cannot remotely call the Admin sign-out endpoint for another user's session without that user's JWT; it does not store other users' tokens.

Users can sign out of the current browser through the header. Other-session revocation for another account is not represented as complete; use Supabase Dashboard session controls for owner-supervised incident response and then deactivate the profile. This limitation is part of the Phase 9 hosted/security acceptance gate.
