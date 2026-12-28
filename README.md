# ApplyKit

A local-first ApplyKit MVP scaffold built with Next.js, React, and TypeScript. The approved product rules and official-source research are in [`docs/BUILD_SPEC.md`](docs/BUILD_SPEC.md).

## Current status

- Local implementation on `arena/cb5f7dbd-applykit`; no production deployment or production merge.
- Browser-local image conversion, resizing, compression, image-to-PDF, PDF merge, page extraction, PDF rewrite, and CV/cover-letter PDF export.
- Worldwide ISO country selector. Passport categories remain disabled until their records are verified, complete, and explicitly launch-enabled; no unverified preset is published.
- A separate **ApplyKit** Supabase project was created in the founder’s existing organization on 2026-12-28. MarketLift was not modified. The initial schema, 249-country seed, owner-role migrations, and payment-management migration are applied to ApplyKit only.
- Visitor Supabase auth uses a publishable key for email/password signup and passwordless email links. Google signup is deferred by the founder and is not part of the current MVP. This workspace has an ignored `.env.local`; no service-role key or credential is committed.
- The `/admin` backend supports founder email/password registration and sign-in. A private confirmed-email trigger assigns owner access only to the configured founder email; visitors receive ordinary accounts, and no password is generated or stored in Git.
- The signed-in account overview reads only the visitor’s own profile, purchase history, entitlements, and credit balance through ApplyKit RLS; `/billing` also reads their subscriptions.
- `/billing` implements the provider-agnostic sandbox billing path: zero-price credit/pass products, idempotent checkout, purchase history, server-side credit and entitlement fulfillment, pending-purchase cancellation, sandbox refunds, and subscription cancellation. Sandbox mode never collects card data or makes a real charge; live provider checkout/KYC remains separately gated.
- Server-only provider frameworks for PayPal Orders API (mock or sandbox REST) and Resend (mock or explicitly enabled REST) are implemented and tested. Mock transports are the default and make no external requests. PayPal live mode is rejected, and real Resend sending requires explicit opt-in. These frameworks are not yet wired to checkout routes or Supabase Auth email delivery.
- The payment API uses a server-only Supabase secret for authenticated RPC calls. The current local environment has publishable browser configuration only, so sandbox API calls report a server-configuration error until that server-only value is supplied locally. No service-role value belongs in Git or any `NEXT_PUBLIC_*` variable.
- `/admin/hosting` is the private owner/admin control center. It includes platform shortcuts, admin catalog visibility, hosting snapshot entry, and owner-only role management. The first owner must be bootstrapped after the founder creates or signs in to an ApplyKit auth user.
- Background removal and production billing remain disabled pending their Phase 0 gates. Owner test access does not bypass official photo, model, payment, deployment, or production MVP gates.
- Netlify Deploy Previews are the intended test path from the Supabase amendment, but Netlify is not available as a connected connector or CLI in this sandbox. No Netlify preview was created and Vercel was not substituted.

## Run locally

```bash
npm install
npm run dev
```

Open the local Next.js preview. The development server binds to `0.0.0.0` for the workspace preview.

Optional Supabase configuration:

```bash
# For a fresh setup, copy .env.example to .env.local.
# If .env.local already exists, merge the needed entries instead of overwriting it.
# Browser configuration: ApplyKit URL and publishable key only.
# Optional server-only sandbox configuration is documented in .env.example.
```

Without the browser variables, the app remains in local mode and its file tools work without an account. Browser variables must never contain a service-role/secret key. `.env.example` provides the Supabase, server-only key, PayPal sandbox, and Resend settings. The PayPal and Resend modules now include mock providers and REST adapters, but the existing checkout and Supabase Auth email flows still use their current sandbox/Supabase paths; live PayPal mode and credentials remain unconfigured.

For local development, fill `.env.local` directly rather than using Netlify. Netlify environment variables would only be needed for a separately approved deployment; no hosting or deployment change is being made here. The browser client accepts ApplyKit's publishable key or legacy anon key through `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `NEXT_PUBLIC_SITE_URL` is optional; current auth redirects use the browser origin and Supabase's redirect allowlist.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Supabase

See [`supabase/README.md`](supabase/README.md) for the organization/quota amendment, applied migrations, payment schema, and owner bootstrap procedure. Do not run ApplyKit migrations against MarketLift or any other project.
