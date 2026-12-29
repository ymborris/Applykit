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
4. `20261228000003_founder_owner` — private founder-email setting and confirmed-email owner trigger.
5. `20261228000004_payment_management` — sandbox products, purchase events, subscriptions, idempotent fulfillment, refunds, and service-role-only payment functions (remote version `20261228185059`).
6. `20261228000005_provider_checkout` — provider order/approval/capture references, idempotent provider checkout, and receipt tracking; all new functions are service-role-only (remote version `20261228200442`).
7. `20261228000006_pricing_ledger_fulfillment` — immutable order snapshots, verified fulfillment, download reservation/release, hardened idempotency, and inactive pricing anchors (remote version `20261229005140`). Local disposable-PostgreSQL integration checks passed 17/17; remote read-only checks confirmed the schema and inactive anchors, not a remote end-to-end payment test.

Local pending, not applied remotely in the current work session:

- `20261228000007_ai_suggestions_admin.sql` — optional AI provider health events and manual Netlify budget fields for the admin dashboard. Apply to ApplyKit only after separate remote-migration approval. See `docs/AI_SETUP.md`.

The current ApplyKit project has the founder email configured privately. It still has zero auth users and zero admin rows until the founder completes real email/password registration and confirmation.

The migration files are in `migrations/`. Do not run them against MarketLift or any other project.

## Browser configuration

For local browser development, set:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-applykit-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

The current workspace has an ignored `.env.local` with the ApplyKit publishable configuration. The browser client also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY` as a legacy alternative; use only ApplyKit-owned browser-safe keys. Never commit `.env.local` or put a service-role key in any `NEXT_PUBLIC_*` variable. `NEXT_PUBLIC_SITE_URL` is optional because auth redirects currently use the browser origin and the project's redirect allowlist.

The account page supports visitor email/password signup and passwordless **Email me a sign-in link** creation. The `/admin` page also supports founder email/password registration and sign-in. Redirects use the current browser origin and `/account`, `/admin`, or `/billing`. The ApplyKit project's site URL and redirect allowlist must include every preview origin; the current Arena preview and localhost were configured for these paths, and the Netlify Deploy Preview origin must be added when it becomes available. Google signup is deferred by the founder and requires no provider configuration for the current MVP.

Email confirmation remains enabled. Hosted Supabase projects have a best-effort built-in email service for local testing (currently rate-limited); custom SMTP is recommended for production delivery. No SMTP secret or service-role key belongs in this repository.

Signed-in visitors can read their own profile, purchase history, entitlements, and credit balance through ApplyKit RLS; `/billing` also reads their subscriptions. The account overview is read-only; `/billing` provides provider-aware purchase management and receipt actions.

The payment migration adds zero-price `sandbox_photo_credit`, `sandbox_credits_4`, and 30-day `sandbox_job_search_pass` test products. Sandbox checkout, completion, pending cancellation, refund compensation, and subscription cancellation use server-side RPCs with stable idempotency keys. Sandbox mode does not renew subscriptions, collect card data, submit KYC, or make real charges. The additive provider migration does not seed paid products or prices; migration `000006` subsequently adds inactive pricing anchors only and does not enable a paid catalog.

Payment API routes require a server-only Supabase secret/key in `APPLYKIT_SERVICE_ROLE_KEY` or `SUPABASE_SERVICE_ROLE_KEY`; the current local `.env.local` contains only the publishable browser configuration. Never put that server value in a `NEXT_PUBLIC_*` variable or commit it. The generic webhook verifies raw-body HMAC for sandbox events only and stores safe metadata, not the raw payload. PayPal uses `/api/payments/paypal/webhook` with PayPal-native signature verification and mode-specific webhook IDs.

## Owner bootstrap

The new ApplyKit project had zero auth users when setup began. Do not assume the organization member UUID is an ApplyKit auth user UUID.

The founder email is stored only in the private `public.app_settings` table in the ApplyKit project, not in Git or browser code. The migration `20261228000003_founder_owner` adds a definer trigger on `auth.users`; it never inserts into `auth.users` and never creates a password.

1. Open `/admin`, enter the founder email, choose your own password, and select **Create account**.
2. Confirm the email. The trigger checks the real auth user's confirmed email against the private setting and assigns that user's UUID the `owner` role in `public.admins` if no owner exists.
3. Return to `/admin` and sign in with the same email and password. The owner can manage roles, read admin catalog records, and enter hosting snapshots.

Visitors using any other email receive ordinary accounts and cannot claim owner access. If an owner already exists, the trigger does not replace it.

Owner access is highest privilege, but it does not bypass official-source verification, background-model approval, production payments, deployment credits, or production MVP approval. No owner email or UUID is hardcoded in the repository.
