# ApplyKit AI suggestions — local setup and Netlify variables

ApplyKit's AI suggestions are an **optional, authenticated, server-side feature**. They are separate from browser-local file processing and from payments. This workspace contains the implementation and tests locally; it does not deploy the site or apply the new admin migration remotely.

## What AI can and cannot do

The server allows suggestions only for these fields:

- CV: professional headline, profile summary, experience/duties, and skills.
- Cover letter: the letter body only.

AI cannot suggest identity details, a target job title or company, degrees, education facts, employment dates, or duration of study. Suggestions are shown for review and are not applied until the user chooses **Apply suggestion**. Uploaded ID, education, CV, PDF, DOCX, and image documents are processed **locally in the browser only**. Their contents are not sent to an AI provider or stored by the document-import panel.

## Netlify environment variables

Open **Netlify → Site configuration → Environment variables → Add a variable**. Enter each name and value directly in Netlify. Do not paste API keys into Git, chat, browser code, or a `NEXT_PUBLIC_*` variable.

```dotenv
# Optional provider selection and fallback
AI_PROVIDER=auto
AI_PROVIDER_ORDER=openai,gemini,grok
AI_AUTO_FALLBACK=true

# OpenAI — server only
OPENAI_API_KEY=

# Gemini — server only
GEMINI_API_KEY=

# Grok / xAI — server only
GROK_API_KEY=
```

ApplyKit discovers an available model from each provider's own model-list API using the configured key. You do not need to set a model name in Netlify. You can configure only one provider; missing keys are skipped during automatic fallback. Model availability and free quota still depend on the provider account.

`AI_PROVIDER` can be `auto`, `openai`, `gemini`, or `grok`. A specific value restricts the route to that provider. With `auto`, `AI_PROVIDER_ORDER` controls the attempt order. `AI_AUTO_FALLBACK=true` (the default) tries the next configured provider after an error or quota/rate-limit response. Set it to `false` to disable failover.

After changing environment variables, use Netlify's normal redeploy process when you are ready. No redeploy is part of this local work.

## Required ApplyKit server configuration

AI requests also require the existing ApplyKit Supabase server configuration and a signed-in user:

```dotenv
APPLYKIT_SUPABASE_URL=
APPLYKIT_SERVICE_ROLE_KEY=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

The browser sends the user's access token to `/api/ai/suggest`; the route verifies it with ApplyKit Supabase. The service-role key and AI keys never appear in browser code. If Supabase or a provider is unavailable, the route returns a safe error and leaves the user's text unchanged.

## Admin error and quota notifications

Provider errors, quota/rate-limit responses, and fallback events are written to `public.ai_provider_events` with safe metadata only. No prompt, profile text, uploaded document, API key, or provider response is stored.

The required local migration is:

```text
supabase/migrations/20261228000007_ai_suggestions_admin.sql
```

**It has not been applied to the remote ApplyKit project in this work session.** After separate remote-migration approval, apply it to ApplyKit only. Then open **Admin control center → AI provider notifications** to review recent events. Until then, the admin panel explicitly reports that the event log is not migrated instead of hiding the problem.

The same local migration adds optional manual Netlify budget fields to `credit_snapshots`. The admin credits dashboard keeps Netlify team credits separate from ApplyKit user credits and labels per-site values as manual estimates, not Netlify API actuals.

## Phase 3: paid AI generation (optional, cost-capped)

Phase 3 adds optional paid AI features (AI essay, summary, flashcards, practice
test, paraphraser, advanced grammar, full web-similarity report, seller AI
assists, and the Translate & Text provider block). They reuse the same server
keys above plus the existing account, credit, pass, and owner-access flows:

- Every AI unit is **fail-closed**: `provider_unit_controls.status = 'active'`
  requires a passed measured-cost spike, `cost_spike_passed` evidence (Translate
  also requires `layout_sample_reviewed`), and a positive budget, set only
  through `/admin` (`set_ai_unit_control`, `set_translate_block_provider_control`).
- The founder-editable **global monthly AI budget** (`ai_budget_settings`,
  default **$25**) is the kill-switch: when the month's recorded spend would
  exceed it, `claim_ai_generation` raises `monthly AI budget reached` and the
  tools run their free deterministic version instead of blocking the user.
- New migration (local-only this session, like the others):
  `supabase/migrations/20261228000018_ai_generation_unlock.sql` — word-block
  scopes, exact-input cache (`ai_generation_cache`), budget settings,
  paraphrase-preview accounting, and the owner-only control RPCs.
- Plagiarism's full report additionally needs a search provider key
  (`SERPER_API_KEY`, $1.00/1k queries published) to run verbatim quoted-phrase
  web checks before the AI synthesis; without it, the report stays locked and
  nothing is faked.
- Spike table, estimates, tariffs, and the activation checklist: `docs/BUILD_SPEC.md` §17.
- **Key status correction (2026-12-28, founder-confirmed):** all AI provider
  keys are configured in the Netlify deployment runtime; the local workspace
  `.env.local` holds no secrets by design and says nothing about production.
  Status: **keys configured in Netlify; live spike pending preview deploy.**
  After the preview deploy, run one tiny sample per AI feature, enter the
  measured cost + unit budget in `/admin`, and activate. `/admin` AI controls
  display per-provider "key configured: yes/no" (status only, never values).
