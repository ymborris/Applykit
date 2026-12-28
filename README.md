# ApplyKit

A local-first ApplyKit MVP scaffold built with Next.js, React, and TypeScript. The approved product rules and official-source research are in [`docs/BUILD_SPEC.md`](docs/BUILD_SPEC.md).

## Current status

- Local implementation on `arena/cb5f7dbd-applykit`; no production deployment or production merge.
- Browser-local image conversion, resizing, compression, image-to-PDF, PDF merge, page extraction, PDF rewrite, and CV/cover-letter PDF export.
- Worldwide ISO country selector. Passport categories remain disabled until their records are verified, complete, and explicitly launch-enabled; no unverified preset is published.
- A separate **ApplyKit** Supabase project was created in the founder’s existing organization on 2026-12-28. MarketLift was not modified. The initial schema, 249-country seed, and owner-role migrations are applied to ApplyKit only.
- Visitor Supabase auth uses a publishable key for email/password signup and passwordless email links. Google signup is deferred by the founder and is not part of the current MVP. This workspace has an ignored `.env.local`; no service-role key or credential is committed.
- The `/admin` backend supports founder email/password registration and sign-in. A private confirmed-email trigger assigns owner access only to the configured founder email; visitors receive ordinary accounts, and no password is generated or stored in Git.
- The signed-in account overview reads only the visitor’s own profile, purchase history, entitlements, and credit balance through ApplyKit RLS. Checkout, refunds, and subscription changes remain disabled pending the payment approval path.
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
cp .env.example .env.local
# Add only the ApplyKit project URL and publishable key; never a service-role key.
```

Without those variables, the app remains in local mode and its file tools work without an account.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Supabase

See [`supabase/README.md`](supabase/README.md) for the organization/quota amendment, applied migrations, and owner bootstrap procedure. Do not run ApplyKit migrations against MarketLift or any other project.
