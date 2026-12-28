# ApplyKit

A local-first ApplyKit MVP scaffold built with Next.js, React, and TypeScript. The approved product rules and official-source research are in [`docs/BUILD_SPEC.md`](docs/BUILD_SPEC.md).

## Current status

- Local-only implementation on `arena/cb5f7dbd-applykit`; **no deployment, production merge, payment provider, KYC application, hosting change, or MarketLift change**.
- Browser-local image conversion, resizing, compression, image-to-PDF, PDF merge, page extraction, PDF rewrite, and CV/cover-letter PDF export.
- Worldwide ISO country selector. Passport categories remain disabled until their records are verified, complete, and explicitly launch-enabled; no unverified preset is published.
- Supabase auth is optional through publishable environment variables. The connected Supabase account was inspected read-only; only MarketLift is visible and it has not been modified.
- Background removal and production billing are intentionally disabled pending their Phase 0 gates.

## Run locally

```bash
npm install
npm run dev
```

Open the local Next.js preview. The development server binds to `0.0.0.0` for the workspace preview.

Optional Supabase configuration:

```bash
cp .env.example .env.local
# Add only a project URL and publishable key; never a service-role key.
```

Without those variables, the app remains in local mode and its file tools work without an account.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Supabase

See [`supabase/README.md`](supabase/README.md). The SQL migration is a draft and has not been applied to any project. Do not run it against MarketLift.
