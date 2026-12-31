# Cloudflare staging (OpenNext) — unlimited free iteration

Status: **connected and live** — the founder connected the repository in the
Cloudflare dashboard (2026-12-30), so every push to the connected branch now
triggers a free staging deploy to the `applykit` worker. Set the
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
   - **Deploy command:** `npx wrangler deploy --keep-vars` (set by the founder
     in the dashboard; belt-and-braces on top of `keep_vars: true` in
     `wrangler.jsonc`, which alone is sufficient)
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

## Environment variables — founder-managed in the Cloudflare dashboard

Founder decision (2026-12-31): **the founder manages ALL variables himself.**
`wrangler.jsonc` intentionally contains **no `vars` block**, so:

- Every deploy preserves every dashboard variable untouched (text and secret).
- Cloudflare has nothing to reconcile → no "sync the wrangler" warnings.
- To change a value, edit it in the dashboard; no repo change is needed.

Reference — variable NAMES the code reads (values are the founder's own,
entered in the dashboard; never stored in this repository):

Text/runtime (Settings → Variables and Secrets), as founder-configured:

- `SUPABASE_URL` — **canonical server URL** (same value as
  `NEXT_PUBLIC_SUPABASE_URL`). The server reads this at runtime; it is not
  build-time inlined. See "Server Supabase names" below.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — browser key only; the server never
  uses the anon/publishable key), `NEXT_PUBLIC_SITE_URL`
- `PAYMENT_PROVIDER` (`paypal`), `PAYPAL_MODE` (staging: `sandbox`),
  `PAYPAL_TRANSPORT` (`rest`), `ALLOW_LIVE_PAYMENTS` (staging: `false`)
- `AI_PROVIDER`, `AI_PROVIDER_ORDER` (`grok,gemini,openai`), `AI_AUTO_FALLBACK`
- `EMAIL_PROVIDER` (`resend`), `ALLOW_EMAIL_SEND` (`true`),
  `EMAIL_FROM` (`support@ymlux.shop`)
- `MICROSOFT_TRANSLATE_REGION` (optional)

Secrets (Settings → Variables and Secrets → type "Secret" — secrets survive
every deploy and were never affected by the earlier sync):

- `SUPABASE_SERVICE_ROLE_KEY` — **canonical server secret** (see below)
- `PAYPAL_SANDBOX_WEBHOOK_ID`, `PAYPAL_LIVE_WEBHOOK_ID` — re-add these two
  under these exact names if they were lost (see note below)
- `PAYPAL_SANDBOX_CLIENT_ID`, `PAYPAL_SANDBOX_CLIENT_SECRET` (needed for
  staging PayPal sandbox checkout), `PAYPAL_LIVE_CLIENT_ID`,
  `PAYPAL_LIVE_CLIENT_SECRET` (production)
- `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROK_API_KEY` (exact names — the code
  reads these, so a key stored under a different name is invisible to the app)
- `GOOGLE_TRANSLATE_API_KEY` or `MICROSOFT_TRANSLATE_API_KEY`, `SERPER_API_KEY`
- `RESEND_API_KEY`
- `PAYMENT_WEBHOOK_SECRET` (only if the generic sandbox HMAC webhook is ever
  used again)

Webhook-ID note (2026-12-31): the founder reported the webhook IDs as
"missend" — if they had been entered as TEXT-type variables, the earlier
config-sync deploys deleted them (text vars outside the synced list were
removed). Re-add them once as **Secret**-type; after re-adding, no deploy can
ever touch them because the config has no `vars` block.

Build-time note: `NEXT_PUBLIC_*` values are inlined into client bundles at
BUILD time. The dashboard runtime variables above cover server code (the
canonical server names below are plain runtime variables, never inlined);
to have the values available during `npm run cf:build` as well, set the same
`NEXT_PUBLIC_*` names under **Workers → applykit → Settings → Builds → Build
variables** (founder-managed, same values). Without them, server rendering
still works but the browser-side Supabase client renders the honest "Local
mode" notices.

### Server Supabase names (canonical — one scheme everywhere)

The server catalog (`/pricing` → `lib/server/product-catalog.ts` via
`lib/server-supabase.ts`) requires exactly two things at runtime:

| Purpose | Canonical name (set this) | Legacy aliases still accepted |
| --- | --- | --- |
| Project URL | `SUPABASE_URL` (text/runtime) | `APPLYKIT_SUPABASE_URL`, then `NEXT_PUBLIC_SUPABASE_URL` |
| Service-role key | `SUPABASE_SERVICE_ROLE_KEY` (Secret) | `APPLYKIT_SERVICE_ROLE_KEY` |

- The **service-role key is required**: it bypasses RLS so draft/inactive
  catalog rows are readable server-side. The server client **never** falls
  back to `NEXT_PUBLIC_SUPABASE_ANON_KEY` / publishable keys — with only an
  anon key set, the server fails closed ("not configured") and `/pricing`
  shows every product as "Database catalog row missing".
- A plain `SUPABASE_URL` runtime variable alone does nothing unless the
  service-role secret above is also present (both are required), and the
  URL under any *other* name (e.g. only `NEXT_PUBLIC_SUPABASE_URL` set as a
  runtime var while the build used a different value) may not resolve —
  set the canonical two names and `/pricing` reads the catalog directly.
- Founder-set variables already in the dashboard under the legacy alias
  names keep working unchanged — **add** the canonical names, do not delete
  or rename existing ones (founder rule below).
- Sanitized startup log: the worker logs one line per isolate,
  `[applykit:config] server Supabase env: SUPABASE_URL=yes/no ...`,
  reporting presence per NAME only — never values. Check Workers →
  applykit → Logs after a deploy to confirm which names resolved. The
  `/pricing` banner likewise names the missing variables (names only).

Founder rule (2026-12-31): **never delete or edit a founder-set
configuration, and never infer values — the founder owns every variable.**

## About the "update your Wrangler configuration to keep deployments in sync" notification

This banner is produced by Cloudflare **Workers Builds** whenever the worker's
dashboard settings were changed after the last deploy — it is Cloudflare
comparing the dashboard against the last-deployed `wrangler.jsonc`, not an
error. In this repository's setup it is **informational only**:

- `wrangler.jsonc` has no `vars` block and sets `keep_vars: true` at the top
  level. VERIFIED against wrangler 4.177's shipped source: deploys resolve
  `keepVars = Boolean(args.keepVars || config.keep_vars)`, so the config flag
  applies even without the CLI flag; with it, the upload metadata carries
  `keep_bindings: ["plain_text","json"]`, which instructs the Cloudflare API
  to PRESERVE every dashboard-set text variable on every deploy. Secrets are
  always preserved on upload. Result: **no deploy — Workers Builds, cf:deploy,
  or cf:deploy:production — can delete or overwrite any dashboard-set
  variable**, text or secret, in either environment.
- After a dashboard edit, the banner disappears again with the next deploy.
- **Do not click the banner's sync button** — it would write dashboard values
  into `wrangler.jsonc`, reintroducing config-managed vars (which is what
  previously deleted founder-set vars). If it is ever clicked by accident,
  the `vars` block it adds must be removed again in the repo.

DECIDED (founder, 2026-12-31): keep Workers Builds and treat the banner as
informational noise — it clears with the next deploy after any dashboard edit.
(GitHub Actions deploys remain the documented fallback if this ever changes.)

Founder directive (2026-12-31): variables are added ONCE in the dashboard and
stay. The `keep_vars: true` guarantee above is what makes that true — verified
at source level, not assumed. `keep_vars` is a top-level-only field (invalid
inside `env.*`; validated clean for both environments).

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
