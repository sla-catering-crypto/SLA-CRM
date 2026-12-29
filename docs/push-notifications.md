# Web Push notifications

Push is optional. In-app notifications remain available when push is unsupported, denied or unconfigured. The browser asks for permission only after the owner chooses to enable push. Each authenticated device has its own subscription; the API returns a masked host in device management, while endpoint keys remain in the private database table and are accessed by the worker only.

## Secrets and configuration

Required values:

- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: public key used by the browser and worker.
- `VAPID_PRIVATE_KEY`: private signing key, Edge Function secret only.
- `VAPID_SUBJECT`: verified `mailto:` or HTTPS contact URI for VAPID.
- `SLA_NOTIFICATION_WORKER_TOKEN`: random worker-to-function bearer token, kept in the Edge Function secret store and Supabase Vault for Cron.

Generate a VAPID key pair on a trusted operator machine with the installed `web-push` package (`pnpm exec web-push generate-vapid-keys --json`). Put the public key in the Vercel environment and Edge Function environment. Put the private key only in the Edge Function secret store. Never paste secrets into chat, SQL, browser code, source control, issue comments or build logs. Keep the worker token in an approved password manager while transferring it to the Edge Function secret store and Vault. Rotate both values using the secret manager procedure.

`supabase/functions/phase8-notification-worker/index.ts` uses the Edge runtime service role key supplied by Supabase, the VAPID secrets and the custom worker token. The custom token is required because this function has `verify_jwt = false` for the Cron caller. Do not expose this function URL with its worker token in browser code.

## Deployment and device checks

Only after owner authorization and hosted migration 017 verification: configure secrets, deploy `phase8-notification-worker`, configure the Vault secret and the reviewed Cron script, then inspect function and delivery logs. Subscribe a synthetic/owner test device only with explicit authorization. Use **Queue test notification** from device settings. Verify delivery and disable/remove the device. This repository work has not deployed the function or sent a push.

Lock-screen text is deliberately generic. It does not include customer names, contacts, addresses, exact amounts, account details, payment references or private URLs. Expired provider endpoints are deactivated. Temporary failures retry within the database maximum; errors stored for the owner are redacted.
