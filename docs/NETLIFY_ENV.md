# ApplyKit Netlify environment checklist

Use these names in **Netlify → Site configuration → Environment variables**. Values are intentionally blank here; never paste secrets into Git or chat. `.env.example` contains the same names for local development. For optional AI provider keys, fallback behavior, privacy rules, and admin notifications, see [`docs/AI_SETUP.md`](AI_SETUP.md).

## Ready-to-paste variable list

```dotenv
# ApplyKit Supabase — browser-safe values
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
# Alternative legacy browser key; use instead of PUBLISHABLE_KEY if needed:
# NEXT_PUBLIC_SUPABASE_ANON_KEY=

# ApplyKit Supabase — server-only values for API routes and RPCs (canonical)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
# Legacy aliases still accepted for existing deployments (prefer canonical):
# APPLYKIT_SUPABASE_URL=
# APPLYKIT_SERVICE_ROLE_KEY=

# Optional server-side AI suggestions (see docs/AI_SETUP.md)
AI_PROVIDER=auto
AI_PROVIDER_ORDER=openai,gemini,grok
AI_AUTO_FALLBACK=true
OPENAI_API_KEY=
GEMINI_API_KEY=
GROK_API_KEY=

# Canonical site origin used for payment return/cancel URLs
NEXT_PUBLIC_SITE_URL=https://applykit.ymlux.shop

# Payment provider selection (safe defaults)
PAYMENT_PROVIDER=sandbox
PAYMENT_MODE=sandbox
PAYPAL_MODE=sandbox
PAYPAL_TRANSPORT=mock

# Optional legacy sandbox-only PayPal fallback
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=

# PayPal sandbox REST and native webhook verification
PAYPAL_SANDBOX_CLIENT_ID=
PAYPAL_SANDBOX_CLIENT_SECRET=
PAYPAL_SANDBOX_WEBHOOK_ID=

# PayPal live REST API and native webhook verification
PAYPAL_LIVE_CLIENT_ID=
PAYPAL_LIVE_CLIENT_SECRET=
PAYPAL_LIVE_WEBHOOK_ID=
ALLOW_LIVE_PAYMENTS=false

# Optional generic HMAC for sandbox events only
PAYMENT_WEBHOOK_SECRET=

# Transactional receipt email (mock by default)
EMAIL_PROVIDER=mock
ALLOW_EMAIL_SEND=false
RESEND_API_KEY=
EMAIL_FROM=
```

## Which entries are needed

| Variable | Required when | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Always for account/billing | ApplyKit project URL; browser-safe. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Always for account/billing | Publishable key only. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional alternative | Legacy browser key; use instead of the publishable key if that is what the project provides. |
| `SUPABASE_URL` | Required for server API routes unless a legacy alias is used | Canonical server URL; same ApplyKit project URL as `NEXT_PUBLIC_SUPABASE_URL`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Required for server API routes | Canonical server-only secret; never use a `NEXT_PUBLIC_*` name, and never substitute the anon/publishable key. |
| `APPLYKIT_SUPABASE_URL` / `APPLYKIT_SERVICE_ROLE_KEY` | Legacy aliases | Still accepted so existing deployments keep working; prefer the canonical names above for new setups. |
| `AI_PROVIDER`, `AI_PROVIDER_ORDER`, `AI_AUTO_FALLBACK` | Optional AI configuration | `auto` tries configured providers in order; fallback defaults to true. See `docs/AI_SETUP.md`. |
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROK_API_KEY` | Optional, server only | Add only the providers you want to use. ApplyKit discovers an available model from each provider; never use a `NEXT_PUBLIC_*` name. |
| `NEXT_PUBLIC_SITE_URL` | Optional for local mock; recommended/required for reliable production PayPal redirects | Canonical HTTPS origin, not a path. |
| `PAYMENT_PROVIDER` | Optional default | `sandbox` is the no-network mock; use `paypal` for PayPal. |
| `PAYMENT_MODE` | Optional default | `sandbox` or `live`; must match `PAYPAL_MODE` when PayPal is selected. |
| `PAYPAL_MODE` | Optional default | `sandbox` or `live`; must match `PAYMENT_MODE` when PayPal is selected. |
| `PAYPAL_TRANSPORT` | Optional default | `mock` makes no requests; use `rest` for PayPal Orders API. Live requires `rest`. |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | Optional legacy sandbox fallback | Never used as live credentials; use the live-specific names below. |
| `PAYPAL_SANDBOX_CLIENT_ID`, `PAYPAL_SANDBOX_CLIENT_SECRET` | Sandbox REST checkout | Sandbox PayPal REST app credentials. |
| `PAYPAL_SANDBOX_WEBHOOK_ID` | Sandbox native webhook | ID from the sandbox PayPal webhook. |
| `PAYPAL_LIVE_CLIENT_ID`, `PAYPAL_LIVE_CLIENT_SECRET` | Live REST checkout | Production PayPal REST app credentials. |
| `PAYPAL_LIVE_WEBHOOK_ID` | Live native webhook | ID from the production PayPal webhook. |
| `ALLOW_LIVE_PAYMENTS` | Required for live mode | Set to `true` only for an explicitly approved production live launch; default is `false`. |
| `PAYMENT_WEBHOOK_SECRET` | Optional generic sandbox webhook | HMAC for generic sandbox events only; not a PayPal secret. |
| `EMAIL_PROVIDER` | Optional default | `mock` sends nothing; use `resend` for transactional receipt email. |
| `ALLOW_EMAIL_SEND` | Required for real Resend delivery | Set to `true` only after sender/API configuration; default is `false`. |
| `RESEND_API_KEY` | Real Resend delivery | Server-only Resend API key. |
| `EMAIL_FROM` | Real Resend delivery | Verified sender, for example `ApplyKit <receipts@example.com>`. |

## Sandbox-first PayPal Orders API

The local sandbox-first catalog contains only `credits_single` ($2.99), `credits_starter` ($4.99), `credits_creator` ($14.99), and `job_search_pass_30d` ($7.99 for 30 days, no auto-renew). PDF/Image Plus and Seller Pro remain inactive anchors. For PayPal sandbox REST instead of the zero-price mock, set these together:

```dotenv
PAYMENT_PROVIDER=paypal
PAYMENT_MODE=sandbox
PAYPAL_MODE=sandbox
PAYPAL_TRANSPORT=rest
ALLOW_LIVE_PAYMENTS=false
NEXT_PUBLIC_SITE_URL=https://applykit.ymlux.shop
PAYPAL_SANDBOX_CLIENT_ID=
PAYPAL_SANDBOX_CLIENT_SECRET=
PAYPAL_SANDBOX_WEBHOOK_ID=
```

Use **sandbox** credentials for this mode; live keys must remain in the live-specific variables below. Configure the sandbox PayPal webhook at `https://<deployed-site>/api/payments/paypal/webhook`. Migrations `20261228000010_paypal_sandbox_first.sql` and `20261228000011_live_payments_and_document_credits.sql` are local until separately approved and applied to ApplyKit only.

## Live PayPal selection

For an explicitly approved live launch, set all of these together:

```dotenv
PAYMENT_PROVIDER=paypal
PAYMENT_MODE=live
PAYPAL_MODE=live
PAYPAL_TRANSPORT=rest
ALLOW_LIVE_PAYMENTS=true
PAYPAL_LIVE_CLIENT_ID=
PAYPAL_LIVE_CLIENT_SECRET=
PAYPAL_LIVE_WEBHOOK_ID=
NEXT_PUBLIC_SITE_URL=https://applykit.ymlux.shop
```

Netlify supplies `NODE_ENV=production`; do not add a separate `NODE_ENV` variable. Live mode also needs active, positive-price, non-sandbox products in ApplyKit’s `credit_products` table and a confirmed owner recorded by `approve_live_paypal_catalog`, which validates the exact six proposed catalog terms. Migration `20261228000006_pricing_ledger_fulfillment` adds inactive price anchors only; it does not activate a paid catalog or approve live payments. The code fails closed if live credentials, production mode, explicit opt-in, or a paid catalog entry is missing. Generic `PAYPAL_*` credentials are sandbox-only and are never used for live checkout; verify the dedicated live values in the Netlify UI without exposing them.

## Settings outside Netlify environment variables

- **Supabase Auth redirects:** retain the preview/local allowlist and add the production `/account`, `/admin`, and `/billing` URLs for `https://applykit.ymlux.shop` when that site is deployed. Email confirmation remains enabled.
- **PayPal webhook:** use `https://<deployed-site>/api/payments/paypal/webhook`; create separate sandbox and live webhooks and copy their IDs into the corresponding `PAYPAL_*_WEBHOOK_ID` variable. The route verifies signatures with PayPal and accepts capture completion, denial, pending, and refund events without storing raw webhook bodies.
- **Resend:** verify the sender domain/address before enabling real receipt delivery. Supabase Auth continues to send signup and magic-link email through Supabase; Resend is used for ApplyKit purchase receipts.
- **Netlify build:** `netlify.toml` uses `npm run build` and `.next`; Netlify’s current OpenNext adapter is automatic and is not pinned to a legacy plugin version.
