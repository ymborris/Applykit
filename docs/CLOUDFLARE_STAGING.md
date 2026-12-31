# Cloudflare staging (OpenNext) — unlimited free iteration

Status: **connected and live** — the founder connected the repository in the
Cloudflare dashboard (2026-12-30), so every push to the connected branch now
triggers a free staging deploy to the `applykit-staging` worker. Set the
environment variable names from the list below in the Cloudflare UI to enable
accounts and paid flows on staging.
Netlify remains the production-only target: **Netlify automatic deploys and
deploy previews are disabled; every Netlify deploy burns team credits, so
Netlify deploys are manual production actions only.**

The rule, in one line: **push → free Cloudflare staging deploy; Netlify →
manual production deploy only (53 team credits left, reserved).**

## How it works

- `@opennextjs/cloudflare` (devDependency) + `wrangler` (devDependency) turn
  the existing Next.js build into a Workers bundle without touching app code.
  No Cloudflare-specific APIs are used anywhere in the app — only config files
  and devDependencies know about Cloudflare.
- `next.config.ts` calls `initOpenNextCloudflareForDev()` inside a
  `NODE_ENV === 'development'` guard, so `next build` (Netlify/local) and the
  OpenNext build are completely unaffected; the guard exists only so `next
  dev` can expose staging bindings locally.
- `wrangler.jsonc` defines two environments:
  - default (top-level) = **applykit-staging** — the free staging worker;
  - `env.production` = **applykit-production** — the production worker,
    deployed manually (`npm run cf:deploy:production`).
- The incremental cache uses the default (dummy) implementation: ApplyKit uses
  plain static prerendering plus force-dynamic routes and no ISR, so no R2/DO
  bindings are required. If ISR is ever introduced, add the R2 cache per
  https://opennext.js/cloudflare.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run build` | plain `next build` — the Netlify production path (unchanged) |
| `npm run cf:build` | `opennextjs-cloudflare build` → `.open-next/worker.js` + assets |
| `npm run cf:preview` | local Workers runtime (`wrangler dev`) against the built bundle |
| `npm run cf:deploy` | build + deploy to the **staging** worker |
| `npm run cf:deploy:production` | build + deploy to the **production** worker env |
| `npm run cf:typecheck` | dry-run worker packaging + config validation |

`.open-next/` and `.wrangler/` are build outputs and are gitignored.

## Founder click-path to connect the repository (one-time)

1. Cloudflare dashboard → **Workers & Pages → Create → Workers → Import a
   repository** (or Manage → Build → Connect on an existing Worker).
2. Authorize GitHub and pick the `ymborris/Applykit` repository and the
   `arena/cb5f7dbd-applykit` branch (after merge: `main`).
3. Build settings (Workers Builds → Settings → Builds & deployments):
   - **Build command:** `npm run cf:build`
   - **Deploy command:** `npx wrangler deploy`
   Both fields are dashboard settings and cannot be set from the repository.
   The first deploy failed with "Could not find compiled Open Next config"
   because only the deploy command was configured — OpenNext never builds on
   deploy, so the build command is mandatory. A warning about multiple
   environments is cosmetic: with no `--env` flag, `npx wrangler deploy`
   targets the top-level (staging) environment, which is what staging pushes
   should do.
4. The worker name in the default environment of `wrangler.jsonc` is
   **`applykit`**, matching the worker the founder connected. Production
   deploys stay manual (`npm run cf:deploy:production`, worker
   `applykit-production`) until the founder decides otherwise.
5. Save. Every pushed commit to the connected branch now deploys to free
   staging automatically — unlimited iteration, zero team credits burned.

## Environment variables — text vars synced in `wrangler.jsonc`, secrets dashboard-only

**Text (non-secret) variables are now maintained in `wrangler.jsonc`** (staging:
top-level `vars`; production: `env.production.vars`). They were synced from the
founder-approved dashboard values on 2026-12-31. Every deploy replaces the
worker's dashboard TEXT variables with that list — so **edit text vars in
`wrangler.jsonc` and push; do not edit them in the dashboard** (a dashboard
text var that is not in the synced list is deleted by the next deploy).

- Staging worker: `applykit` at https://applykit.btaleteh.workers.dev
- Production env: `applykit-production`, `NEXT_PUBLIC_SITE_URL` =
  `https://applykit.ymlux.shop`

Synced text var names (values live in `wrangler.jsonc`):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key — public by design)
- `NEXT_PUBLIC_SITE_URL`
- `PAYMENT_PROVIDER` (`paypal` — PayPal REST provider in both), `PAYPAL_MODE`
  (staging: `sandbox`; production env: `live`), `PAYPAL_TRANSPORT` (`rest`),
  `ALLOW_LIVE_PAYMENTS` (staging: `false`; production env: `true`) — staging
  runs the real PayPal provider against sandbox endpoints until the founder
  migrates to Cloudflare fully
- `AI_PROVIDER`, `AI_PROVIDER_ORDER` (founder order: `grok,gemini,openai`),
  `AI_AUTO_FALLBACK`
- `EMAIL_PROVIDER` (`resend`), `ALLOW_EMAIL_SEND` (`true`),
  `EMAIL_FROM` (`support@ymlux.shop`)
- `MICROSOFT_TRANSLATE_REGION` (omitted — not set)

Founder rule (2026-12-31): **never delete or edit a founder-set configuration.
Values are synced only from what the founder states — never inferred — and the
founder confirms the complete var list before each deploy.**

**Secret-type variables stay dashboard-only forever** (Workers → applykit →
Settings → Variables and Secrets → type "Secret"). Secrets survive every
deploy. Required secret names:

- `SUPABASE_SERVICE_ROLE_KEY`
- `PAYMENT_PROVIDER` (= `paypal`), `PAYPAL_MODE`, `PAYPAL_TRANSPORT` (= `rest`)
- `PAYPAL_LIVE_CLIENT_ID`, `PAYPAL_LIVE_CLIENT_SECRET`,
  `PAYPAL_LIVE_WEBHOOK_ID`, `ALLOW_LIVE_PAYMENTS`
- `AI_PROVIDER`, `AI_PROVIDER_ORDER`, `AI_AUTO_FALLBACK`
- `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROK_API_KEY`
- `GOOGLE_TRANSLATE_API_KEY` or `MICROSOFT_TRANSLATE_API_KEY`,
  `MICROSOFT_TRANSLATE_REGION`
- `SERPER_API_KEY`
- `RESEND_API_KEY` (transactional email sending)
- `PAYMENT_WEBHOOK_SECRET` (only needed if the generic sandbox HMAC webhook is
  ever used again)

Important: never set real PayPal live secrets on the staging worker — staging
runs unauthenticated public traffic. Staging can omit the PayPal variables
entirely (checkout then fails closed with "not configured", which is the
correct honest behaviour).

## Free-plan limits — verified numbers

- Worker bundle measured by `npm run cf:typecheck`:
  **14,132 KiB raw / 3,060 KiB compressed**. The Workers **free plan caps the
  compressed worker at 3 MB (3,072 KiB)** — we are under the cap but only by
  ~12 KiB. If a future dependency pushes the bundle over the limit, staging
  uploads will be rejected; the options are (a) trim server-only
  dependencies, (b) move the worker to the $5/month Workers plan (10 MB cap),
  or (c) deploy staging as a paid worker. Nothing to fix today, but treat any
  new server dependency as a bundle-size risk.
- Free plan runtime: 100,000 requests/day, 10 ms CPU per invocation (with
  occasional bursts), 128 MB memory (fixed by the platform; there is no
  memory/CPU knob to set on the free plan, so none is configured in
  `wrangler.jsonc`). Staging-scale traffic fits comfortably; if a route ever
  trips the CPU limit it returns 1102 — report it and we move that route's
  heavy work to the client (as it already is for all media processing).

## Verified locally (2026-12-30 sandbox)

- `npx tsc --noEmit` exit 0.
- `npm run test` — 62 files / 273 tests passing.
- `npm run build` (Netlify path) — exit 0, 108 static pages.
- `npm run cf:build` — exit 0, worker saved to `.open-next/worker.js` (one
  harmless esbuild `equals-negative-zero` lint warning inside bundled Next.js
  internals, not project code).
- `npm run cf:typecheck` — exit 0, bindings resolved (`ASSETS`).
- Smoke on the local Workers runtime (`npm run cf:preview`):
  `GET /` 200 · `GET /pricing` 200 · `GET /account` 200 · `GET /students` 200
  · `GET /pdf/ocr` 200 · `POST /api/payments/paypal/webhook` **503** (route
  exists and fails closed without PayPal config — a 404 here would mean the
  route was missing) · `GET /api/ai/provider-status` **401** (owner gate
  works on Workers). No runtime errors in the worker logs.
