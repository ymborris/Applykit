# Supabase setup (local draft)

The connected Supabase account currently exposes only the existing **MarketLift** project. It was inspected read-only and has not been changed.

` migrations/20261228000000_initial_schema.sql` is a local schema draft for a future, separate ApplyKit project. It has **not** been applied to any project. Review the RLS policies, credit-ledger transaction, and admin model before applying them.

For local development, optionally set:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-applykit-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Use only a publishable key in browser code. Never put a service-role key in `NEXT_PUBLIC_*` variables or commit credentials. Creating a separate ApplyKit project, applying migrations, and enabling auth require the appropriate founder approval and setup.
