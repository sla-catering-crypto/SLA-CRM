# Environment setup

Use the existing Supabase Cloud project and Vercel workflow. No Docker, local PostgreSQL, Supabase local stack or alternate project is required.

Copy `.env.example` to ignored `.env.local` and fill values directly on the trusted operator machine:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://rjjhcmoquthgzwxlmmlq.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_VAPID_PUBLIC_KEY=your_public_vapid_key
VAPID_PRIVATE_KEY=your_private_vapid_key
VAPID_SUBJECT=mailto:security@example.com
```

The private VAPID key belongs only in the hosted Edge Function secret store for production. The private key must never be exposed by a `NEXT_PUBLIC_` variable. Keep `.env.local` ignored and do not send secret values through chat. For production, set the public app URL and VAPID public key in the correct Vercel environments; set the private VAPID key, subject and worker token only as protected Edge Function secrets. See `docs/push-notifications.md`.

Install the committed lockfile with `pnpm install --frozen-lockfile`, then use `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm test:e2e`, and `pnpm build`. Hosted RLS tests remain disabled unless explicitly configured for an isolated synthetic test environment.
