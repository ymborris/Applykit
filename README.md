# ApplyKit

A lxoncal-first. ApplyKit MVP built with Next.js, React, TypeScript, and Supabase. The approved product rules and official-source research are in [`docs/BUILD_SPEC.md`](docs/BUILD_SPEC.md).

## Current status

- Implementation is on `arena/cb5f7dbd-applykit`. No production deployment, DNS change, KYC submission, or PR merge has been performed. MarketLift was not modified.
- Browser-local image conversion, resizing, compression, image-to-PDF, PDF merge, page extraction, PDF rewrite, and CV/cover-letter PDF export are implemented.
- The worldwide ISO country selector is implemented. Passport categories remain disabled until their records are verified, complete, and explicitly launch-enabled; no unverified preset is published.
- A separate **ApplyKit** Supabase project (`gfvehtbijnxaosbyplqr`) is active in `us-west-2`. The initial schema, 249-country seed, owner-role migrations, payment-management migration, and additive provider-checkout migration are applied to ApplyKit only.
- Visitor Supabase auth uses a publishable key for email/password signup and passwordless email links. Google signup is deferred by the founder and is not part of the current MVP. Email confirmation remains enabled.
- `/admin` supports founder email/password registration and sign-in. A private confirmed-email trigger assigns owner access automatically; visitors receive ordinary accounts. No password is generated or stored in Git.
- The signed-in account overview reads only the visitor’s own profile, purchase history, entitlements, and credit balance through ApplyKit RLS; `/billing` also reads their subscriptions.
- `/billing` now uses the server-side payment provider framework. The default is a deterministic zero-price sandbox mock with idempotent checkout, purchase history, credit/entitlement fulfillment, pending-purchase cancellation, refunds, and test subscription cancellation. Mock checkout makes no network request and works in deployed previews.
- The local CV workspace includes reviewed AI wording suggestions with automatic provider fallback, local-only document import, and classic/modern/compact styles. AI keys are server-only, suggestions require sign-in and review, and uploaded document contents are never sent to an AI provider. The related admin migration `20261228000007_ai_suggestions_admin.sql` remains local and unapplied; see `docs/AI_SETUP.md`.
- `20261228000006_pricing_ledger_fulfillment.sql` passed 17/17 integration checks against disposable local PostgreSQL and is applied to ApplyKit remotely (remote version `20261229005140`). Later local migrations `20261228000010_paypal_sandbox_first.sql` and `20261228000011_live_payments_and_document_credits.sql` add exactly four PayPal one-time products, separate CV/cover-letter charges, and the atomic two-document ZIP policy; they have not been applied remotely. CV and cover-letter downloads each cost 1 credit without a Pass; the ZIP costs 2 credits total without a Pass and 0 extra with an active in-scope Pass. No live payment, production deployment, PR merge, DNS change, or MarketLift change was made.
- PayPal Orders API REST routes support sandbox and explicitly enabled live configuration, approval redirects, authenticated capture, native PayPal webhook verification, capture amount checks, and capture refunds. Generic HMAC webhooks are restricted to sandbox events. The sandbox-first catalog contains only `credits_single`, `credits_starter`, `credits_creator`, and `job_search_pass_30d`; PDF/Image Plus and Seller Pro remain inactive anchors. Live mode still requires production mode, matching live settings, explicit `ALLOW_LIVE_PAYMENTS=true`, dedicated `PAYPAL_LIVE_*` credentials, and a separate database `approved_by` identity.
- Authenticated purchase receipts use the email provider framework. The default mock sends no email; real Resend delivery requires explicit opt-in and verified sender configuration. Supabase Auth continues to handle signup and magic-link email.
- `/admin/hosting` is the private owner/admin control center with platform shortcuts, admin catalog visibility, hosting snapshot entry, and owner-only role management.
- Background removal uses browser-local solid-color removal and uniform-border auto-crop; no AI subject-removal model is claimed. Owner test access does not bypass official photo, payment, deployment, or production MVP gates.
- `netlify.toml` contains the current Next.js build settings (`npm run build`, `.next`) and leaves Netlify’s OpenNext adapter unpinned. Netlify was not available as a connected connector, so no Netlify deployment or DNS change was made.

## Run locally

```bash
npm install
npm run dev
```

Open the local Next.js preview. The development server binds to `0.0.0.0` for the workspace preview.

For Supabase configuration, merge the needed entries from `.env.example` into the ignored `.env.local`; do not overwrite an existing local file. Browser variables must contain only the ApplyKit URL and publishable/legacy anon key. Server API routes additionally need `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (canonical; legacy aliases `APPLYKIT_SUPABASE_URL` / `APPLYKIT_SERVICE_ROLE_KEY` and the `NEXT_PUBLIC_SUPABASE_URL` URL fallback are still accepted). The server never falls back to an anon/publishable key. No service-role value belongs in Git or any `NEXT_PUBLIC_*` variable.

Without browser variables, the app remains in local mode and its file tools work without an account. `NEXT_PUBLIC_SITE_URL` is optional for local mock checkout; set the canonical HTTPS origin for a deployed PayPal flow.

## Checks

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```

The provider tests use mocked fetch implementations and send no real PayPal or Resend requests. Playwright tests use only the local preview and local Chromium; install a browser with `npx playwright install chromium` when needed. `PLAYWRIGHT_BASE_URL`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, and `PLAYWRIGHT_NO_SANDBOX=1` can be set for a preinstalled test browser. The E2E suite covers downloads, local OCR/network isolation, deliberately disabled passport gates, and the ungated local background-removal workflow.

## Payment and email workflow

1. Sign in at `/billing` with an ApplyKit account.
2. With the default settings, create a zero-price sandbox checkout and complete, cancel, or refund the test purchase from the purchase table.
3. To use PayPal REST, configure the selected mode’s credentials and `PAYPAL_TRANSPORT=rest`. The sandbox-first catalog contains only the three credit packs and the 30-day Job Search Pass; all are one-time PayPal orders and the pass does not auto-renew. PayPal approval returns to `/billing`; the authenticated capture route verifies the order, amount, and currency before recording capture evidence. The signed PayPal-native webhook is required to fulfill a REST purchase. Configure the corresponding webhook for capture and refund events.
4. Use **Email receipt** on a paid purchase. Mock email mode reports a mock result without sending; Resend mode sends only after its explicit configuration and opt-in.

Refunds use the immutable order snapshot and require a complete, matching snapshot before an external refund is started. Legacy rows without a reconstructable snapshot require manual reconciliation; catalog edits are never used as a substitute for the original order terms.

## Netlify environment variables

See [`docs/NETLIFY_ENV.md`](docs/NETLIFY_ENV.md) for the complete ready-to-paste list, including separate PayPal sandbox and live API variables, required/optional distinctions, and settings that belong in Supabase or PayPal dashboards rather than Netlify.

## Supabase

See [`supabase/README.md`](supabase/README.md) for the organization/quota amendment, applied migrations, payment schema, auth redirect settings, and owner bootstrap procedure. Do not run ApplyKit migrations against MarketLift or any other project..

## One Page Day (Gumroad product, same repo, no app code)

[`products/one-page-day/`](products/one-page-day/) holds the **One Page Day** printable planner
bundle - an independent digital product, not part of the ApplyKit app. It is built by a
self-contained Python toolchain (`products/one-page-day/build/build.sh`) that renders the
A4/US Letter fillable PDFs, the CSV/XLSX tracker, the example week and the setup guide, then
`verify.py` checks page geometry, form fields, data shapes and the no-medical-claims /
no-guilt copy policy before anything is uploaded. See
[`products/one-page-day/README.md`](products/one-page-day/README.md).
