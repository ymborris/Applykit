import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const owner = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';

function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
function value<T>(result: { rows: unknown[] }, key: string): T {
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`Missing ${key}`);
  return json<T>(row[key]);
}
/** Text/scalar-returning functions come back as plain strings, not JSON. */
function text<T>(result: { rows: unknown[] }, key: string): T {
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`Missing ${key}`);
  return row[key] as T;
}

async function makeDb() {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, created_at timestamptz not null default now());
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
  `);
  for (const file of readdirSync('supabase/migrations').filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8').replace(/create extension if not exists pgcrypto;/g, ''));
  }
  for (const [id, email] of [[owner, 'owner@example.test'], [user, 'user@example.test']] as const) {
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
  }
  await db.query("insert into public.admins(user_id,role) values($1,'owner')", [owner]);
  await db.query("select public.apply_credit_entry($1,10,'test','test',null,'ai-test-user-credit')", [user]);
  return db;
}

async function asOwner(db: PGlite) {
  await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${owner}'::uuid $$;`);
}
async function asUser(db: PGlite) {
  await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${user}'::uuid $$;`);
}

describe('AI generation unlock database policy (PGlite)', () => {
  it('seeds word-block scopes and keeps every AI unit fail-closed', async () => {
    const db = await makeDb();
    try {
      const scopes = await db.query("select tool, available, input_kind, page_block_size, credit_cost from public.download_tool_scopes where tool in ('ai-essay','paraphraser','seller-keyword-ai') order by tool");
      const rows = scopes.rows as Array<{ tool: string; available: boolean; input_kind: string; page_block_size: number | null; credit_cost: number }>;
      expect(rows.map((row) => row.tool)).toEqual(['ai-essay', 'paraphraser', 'seller-keyword-ai']);
      for (const row of rows) {
        expect(row.available).toBe(false);
        expect(row.input_kind).toBe('words');
        expect(row.credit_cost).toBe(1);
      }
      const controls = await db.query("select unit, status, spike_status from public.provider_unit_controls where unit = 'ai-summary'");
      expect((controls.rows[0] as Record<string, unknown>)).toMatchObject({ unit: 'ai-summary', status: 'locked', spike_status: 'pending' });
      const budget = await db.query('select monthly_budget_usd from public.ai_budget_settings');
      expect(Number((budget.rows[0] as Record<string, unknown>).monthly_budget_usd)).toBe(25);
    } finally {
      await db.close();
    }
  });

  it('activates only with passed spike, measured cost, evidence, and budget; tariff recomputed', async () => {
    const db = await makeDb();
    try {
      await asOwner(db);
      // Missing evidence → refused.
      await expect(db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.001, JSON.stringify({}), 25])).rejects.toThrow(/evidence/);
      // Zero budget → refused.
      await expect(db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.001, JSON.stringify({ cost_spike_passed: 'true' }), 0])).rejects.toThrow(/positive budget/);
      // Missing measured cost → refused.
      await expect(db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', null, JSON.stringify({ cost_spike_passed: 'true' }), 25])).rejects.toThrow(/spike/);
      // Cost above the inactive threshold → refused.
      await expect(db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.8, JSON.stringify({ cost_spike_passed: 'true' }), 25])).rejects.toThrow(/between 0 and 0.75/);

      const result = value<Record<string, unknown>>(await db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.001, JSON.stringify({ cost_spike_passed: 'true' }), 25]), 'set_ai_unit_control');
      expect(result).toMatchObject({ unit: 'ai-essay', status: 'active', creditCost: 1 });
      const scope = await db.query("select available, credit_cost from public.download_tool_scopes where tool = 'ai-essay'");
      expect((scope.rows[0] as Record<string, unknown>)).toMatchObject({ available: true, credit_cost: 1 });

      // Tariff auto-flips to 2 credits at a higher measured cost.
      await db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.5, JSON.stringify({ cost_spike_passed: 'true' }), 25]);
      const scoped = await db.query("select credit_cost from public.download_tool_scopes where tool = 'ai-essay'");
      expect(Number((scoped.rows[0] as Record<string, unknown>).credit_cost)).toBe(2);

      // Non-owners cannot activate.
      await asUser(db);
      await expect(db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.001, JSON.stringify({ cost_spike_passed: 'true' }), 25])).rejects.toThrow();
    } finally {
      await db.close();
    }
  });

  it('claims against the global budget, is idempotent per download, and reverses on release', async () => {
    const db = await makeDb();
    try {
      await asOwner(db);
      // Activate ai-essay cheaply and raise the per-unit budget high.
      await db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['ai-essay', 'active', 'passed', 0.001, JSON.stringify({ cost_spike_passed: 'true' }), 1000]);
      await db.query('select public.set_ai_budget_settings($1)', [0.004]);

      // Reserve a 2000-word essay download as the paying user (1 credit).
      await asUser(db);
      const reserve = value<Record<string, unknown>>(
        await db.query('select public.reserve_download_v2($1,$2,null,$3,1,$4)', [user, 'ai-essay', 'ai-essay-0001', 2000]), 'reserve_download_v2');
      const downloadId = String(reserve.downloadId);
      expect(reserve.status).toBe('reserved');

      // Claim under the $0.004 global budget: estimated cost is 0.001 (1 block).
      const claim = text<string>(await db.query('select public.claim_ai_generation($1,$2,$3,$4,$5)',
        [user, downloadId, 'ai-essay', downloadId, 2000]), 'claim_ai_generation');
      expect(claim).toBeTruthy();

      // Idempotent: the same download re-claims the same usage row.
      const claimAgain = text<string>(await db.query('select public.claim_ai_generation($1,$2,$3,$4,$5)',
        [user, downloadId, 'ai-essay', downloadId, 2000]), 'claim_ai_generation');
      expect(claimAgain).toBe(claim);

      // A second download would exceed the $0.004 budget → refused.
      await asOwner(db);
      await db.query('select public.set_ai_budget_settings($1)', [0.0015]);
      await asUser(db);
      const reserve2 = value<Record<string, unknown>>(
        await db.query('select public.reserve_download_v2($1,$2,null,$3,1,$4)', [user, 'ai-essay', 'ai-essay-0002', 2000]), 'reserve_download_v2');
      await expect(db.query('select public.claim_ai_generation($1,$2,$3,$4,$5)',
        [user, reserve2.downloadId, 'ai-essay', String(reserve2.downloadId), 2000])).rejects.toThrow(/monthly AI budget reached/);

      // Releasing the first claim frees budget headroom (reverse-on-failure).
      await db.query('select public.release_provider_unit_usage($1,$2)', [downloadId, user]);
      const claimRetry = text<string>(await db.query('select public.claim_ai_generation($1,$2,$3,$4,$5)',
        [user, reserve2.downloadId, 'ai-essay', String(reserve2.downloadId), 2000]), 'claim_ai_generation');
      expect(claimRetry).toBeTruthy();
    } finally {
      await db.close();
    }
  });

  it('rate-limits and budget-counts free paraphrase previews', async () => {
    const db = await makeDb();
    try {
      await asOwner(db);
      await db.query('select public.set_ai_unit_control($1,$2,$3,$4,$5::jsonb,$6)',
        ['paraphraser', 'active', 'passed', 0.0001, JSON.stringify({ cost_spike_passed: 'true' }), 100]);
      await asUser(db);
      for (let index = 0; index < 5; index += 1) {
        const remaining = text<number>(await db.query('select public.claim_ai_text_preview($1,$2,$3)', [user, 'paraphraser', 0.01]), 'claim_ai_text_preview');
        expect(remaining).toBe(4 - index);
      }
      await expect(db.query('select public.claim_ai_text_preview($1,$2,$3)', [user, 'paraphraser', 0.01]))
        .rejects.toThrow(/rate limit/);
    } finally {
      await db.close();
    }
  });

  it('keeps the cached exact-input store source-text-free', async () => {
    const db = await makeDb();
    try {
      const hash = 'a'.repeat(64);
      await db.query('select public.put_ai_generation_cache($1,$2,$3,$4,$5)', ['ai-essay', hash, 'gemini', null, 'AI DRAFT — reviewed body']);
      expect(text<string>(await db.query('select public.get_ai_generation_cache($1,$2)', ['ai-essay', hash]), 'get_ai_generation_cache')).toContain('AI DRAFT');
      // Only the hash/provider/output live in the cache table.
      const columns = await db.query("select column_name from information_schema.columns where table_name = 'ai_generation_cache'");
      const names = columns.rows.map((row) => String((row as Record<string, unknown>).column_name));
      expect(names).toEqual(expect.arrayContaining(['unit', 'input_hash', 'provider', 'output']));
      expect(names).not.toContain('input_text');
    } finally {
      await db.close();
    }
  });
});
