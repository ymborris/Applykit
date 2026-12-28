# ApplyKit Supabase setup

## Project and organization decision

On 2026-12-28, a separate **ApplyKit** project (`gfvehtbijnxaosbyplqr`) was created in the founder’s existing Supabase organization, in `us-west-2`, on the Free plan. The founder is verified as Owner of that organization. MarketLift remains a separate project and was not modified.

The organization now has two active Free projects: MarketLift and ApplyKit. Paused projects do not count toward the two-active-project entitlement. Do not create a second account or organization to obtain extra free quota; the entitlement is pooled across organizations where the founder is Owner/Admin.

## Organization-pooled constraints

- Two active Free projects across the founder’s owned organizations.
- **5 GB egress/month shared across both projects**; check organization usage monthly.
- **500 MB database per project**.
- ApplyKit stores only auth/profile, credit-ledger, and admin snapshot data. User photos, PDFs, CV contents, and generated documents are processed locally in the browser and are never stored in Supabase.
- Free projects can pause after approximately one week of inactivity. Check status and restore ApplyKit before testing or launch.
- Plans cannot be mixed within one organization. If ApplyKit alone ever needs paid features, evaluate transferring its project to a separate organization instead of upgrading the whole organization and billing MarketLift too. This paid-feature transfer option does not authorize creating another organization for free quota.

## Testing and migrations

There are no Supabase deploy credits. Do not rely on Supabase preview branches on Free because branch usage is billed per hour. The intended test path is a Netlify Deploy Preview connected to the ApplyKit project, with test data clearly marked and migrations applied from Git.

Netlify is not available as a connected connector or CLI in the current sandbox, so no Netlify Deploy Preview has been created. Do not substitute Vercel or another host without a new decision.

Applied to ApplyKit only:

1. `20261228000000_initial_schema` — tables, RLS, credit ledger, and admin snapshot schema.
2. `20261228000001_seed_countries` — 249 ISO 3166-1 alpha-2 country/territory rows; user-assigned `XK` excluded.
3. `20261228000002_owner_admin` — owner role and owner-only admin-role management.

The migration files are in `migrations/`. Do not run them against MarketLift or any other project.

## Browser configuration

For local development, set only:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-applykit-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

The current workspace has an ignored `.env.local` with the ApplyKit publishable configuration. Never commit it or put a service-role key in `NEXT_PUBLIC_*` variables.

The account page supports visitor email/password signup, passwordless **Email me a sign-in link** creation, and **Continue with Google**. Redirects use the current browser origin and `/account`. The ApplyKit project's site URL and `/account` redirect allowlist must include every preview origin; the current Arena preview and localhost were configured, and the Netlify Deploy Preview origin must be added when it becomes available.

Email confirmation remains enabled. Hosted Supabase projects have a best-effort built-in email service for local testing (currently rate-limited); custom SMTP is recommended for production delivery. No SMTP secret or service-role key belongs in this repository.

Google sign-in requires a Google Cloud OAuth web client and the Google provider enabled in the ApplyKit Supabase dashboard. The Google authorized redirect URI is `https://gfvehtbijnxaosbyplqr.supabase.co/auth/v1/callback`; add the current app origin as an authorized JavaScript origin as well. The provider credentials must be entered securely in Supabase, never committed or pasted into the app. The current ApplyKit auth configuration has Google disabled, so the button is implemented but cannot complete Google sign-in until that provider is configured.

Signed-in visitors can read their own profile, purchase history, entitlements, and credit balance through ApplyKit RLS. These records are read-only in the account overview; checkout, refunds, and subscription changes remain gated by the payment approval path.

## Owner bootstrap

The new ApplyKit project had zero auth users when setup began. Do not assume the organization member UUID is an ApplyKit auth user UUID.

1. Create or sign in to an ApplyKit auth user through the app using email/password, a passwordless email link, or Google after its provider is configured.
2. Confirm the email and verify that the real user exists in the ApplyKit project’s `auth.users` table. Do not insert directly into `auth.users` or invent credentials.
3. Through the authorized service-role administrative path, insert that actual auth UUID into `public.admins` with `role = 'owner'` (or update an existing row).
4. Sign in again and open `/admin/hosting`. The owner can manage roles, read admin catalog records, and enter hosting snapshots.

Owner access is highest privilege, but it does not bypass official-source verification, background-model approval, production payments, deployment credits, or production MVP approval. No owner email or UUID is hardcoded in the repository.
