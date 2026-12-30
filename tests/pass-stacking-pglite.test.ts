import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const owner = '11111111-1111-4111-8111-111111111111';
const stacked = '22222222-2222-4222-8222-222222222222';
const concurrent = '33333333-3333-4333-8333-333333333333';

function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}

async function setup(db: PGlite) {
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
  for (const [id, email] of [[owner, 'owner@example.test'], [stacked, 'stacked@example.test'], [concurrent, 'concurrent@example.test']]) {
    await db.query<any>('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
  }
  await db.query<any>("insert into public.admins(user_id,role) values($1,'owner')", [owner]);
  await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${owner}'::uuid $$;`);
}

async function balance(db: PGlite, userId: string) {
  const result = await db.query<{ current_balance: number }>('select current_balance from public.credit_balances where user_id=$1', [userId]);
  return Number(result.rows[0]?.current_balance ?? 0);
}

async function setBalance(db: PGlite, userId: string, target: number) {
  const current = await balance(db, userId);
  if (current !== target) {
    await db.query<any>(
      'select public.apply_credit_entry($1,$2,$3,$4,null,$5)',
      [userId, target - current, 'test', 'test', `set-balance-${target}-${current}`],
    );
  }
}

describe('shared paid-output pass stacking', () => {
  it('uses General first, falls back at a combined cap, and keeps counters separate', async () => {
    const db = new PGlite();
    try {
      await setup(db);
      await db.query<any>(`insert into public.entitlements(user_id,product_pass_type,starts_at,ends_at,status) values
        ($1,'general-pass',now()-interval '1 day',now()+interval '90 days','active'),
        ($1,'job-search-pass',now(),now()+interval '120 days','active'),
        ($1,'student-pass',now()-interval '2 days',now()+interval '90 days','active')`, [stacked]);

      const cv = json<Record<string, unknown>>((await db.query<any>(
        'select public.reserve_download_v2($1::uuid,$2::text,null,$3::text,1,null)',
        [stacked, 'cv-export', 'general-first-cv-0001'],
      )).rows[0].reserve_download_v2);
      expect(cv).toMatchObject({ authorizationType: 'entitlement', passType: 'general-pass' });

      // Exhaust General's niche allowance without changing any other pass's
      // counter. The next report must use credits and be marked as fallback.
      await db.query<any>(`insert into public.pass_cap_usage(user_id,pass_type,tool,period_start,used_blocks)
        select $1,'general-pass','niche_searches',starts_at,30
        from public.entitlements where user_id=$1 and product_pass_type='general-pass'`, [stacked]);
      await setBalance(db, stacked, 5);
      const before = await balance(db, stacked);
      const quote = json<Record<string, unknown>>((await db.query<any>(
        'select public.quote_download_v2($1::uuid,$2::text,null,1,null)',
        [stacked, 'niche-report'],
      )).rows[0].quote_download_v2);
      expect(quote).toMatchObject({ authorizationType: 'credit', capFallback: true, ledgerReason: 'pass_cap_fallback', sufficient: true });
      const fallback = json<Record<string, unknown>>((await db.query<any>(
        'select public.reserve_download_v2($1::uuid,$2::text,null,$3::text,1,null)',
        [stacked, 'niche-report', 'general-cap-fallback-0001'],
      )).rows[0].reserve_download_v2);
      expect(fallback).toMatchObject({ authorizationType: 'credit', capFallback: true, ledgerReason: 'pass_cap_fallback' });
      expect(await balance(db, stacked)).toBe(before - 1);
      await db.query<any>('select public.release_download($1::uuid,$2::uuid)', [fallback.downloadId, stacked]);
      expect(await balance(db, stacked)).toBe(before);

      // General's combined AI allowance is exhausted, but Student has a
      // separate allowance and period and can still cover the same tool.
      await db.query<any>(`insert into public.pass_cap_usage(user_id,pass_type,tool,period_start,used_blocks)
        select $1,'general-pass','ai_generations_combined',starts_at,50
        from public.entitlements where user_id=$1 and product_pass_type='general-pass'`, [stacked]);
      const selected = json<Record<string, unknown>>((await db.query<any>(
        'select public.select_download_pass($1::uuid,$2::text,1)',
        [stacked, 'ai-summary'],
      )).rows[0].select_download_pass);
      expect(selected).toMatchObject({ selected: true, passType: 'student-pass', capKey: 'summary_flashcard_test_generations', capExhausted: true });
      const periods = await db.query<any>('select pass_type,period_start from public.pass_cap_usage where user_id=$1 order by pass_type', [stacked]);
      expect(periods.rows.map((row) => row.pass_type)).toEqual(['general-pass', 'general-pass']);
    } finally {
      await db.close();
    }
  }, 180_000);

  it('serializes concurrent cap use and rolls back insufficient credit fallback', async () => {
    const db = new PGlite();
    try {
      await setup(db);
      await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${owner}'::uuid $$;`);
      // Activate the ordinary AI summary unit through its owner-only control.
      await db.query<any>(`select public.set_provider_unit_control('ai-summary','active','passed',0.30,1,'{"cost_spike_passed":"true"}'::jsonb,100)`);
      await db.query<any>(`insert into public.entitlements(user_id,product_pass_type,starts_at,ends_at,status)
        values($1,'student-pass',now()-interval '1 day',now()+interval '90 days','active')`, [concurrent]);
      await db.query<any>(`insert into public.pass_cap_usage(user_id,pass_type,tool,period_start,used_blocks)
        select $1,'student-pass','summary_flashcard_test_generations',starts_at,29
        from public.entitlements where user_id=$1 and product_pass_type='student-pass'`, [concurrent]);
      await setBalance(db, concurrent, 1);

      const attempt = (key: string) => db.query<any>(
        'select public.reserve_download_v2($1::uuid,$2::text,null,$3::text,1,5000)',
        [concurrent, 'ai-summary', key],
      ).then((result) => json<Record<string, unknown>>(result.rows[0].reserve_download_v2));
      const results = await Promise.all([attempt('concurrent-cap-a-0001'), attempt('concurrent-cap-b-0001')]);
      expect(results.map((result) => result.authorizationType).sort()).toEqual(['credit', 'entitlement']);
      expect(results.find((result) => result.authorizationType === 'credit')).toMatchObject({ capFallback: true, ledgerReason: 'pass_cap_fallback' });
      const usage = await db.query<any>('select used_blocks from public.pass_cap_usage where user_id=$1 and pass_type=$2', [concurrent, 'student-pass']);
      expect(Number(usage.rows[0].used_blocks)).toBe(30);
      expect(await balance(db, concurrent)).toBe(0);
      expect((await db.query<any>('select count(*)::integer as count from public.downloads where user_id=$1', [concurrent])).rows[0].count).toBe(2);

      await expect(attempt('concurrent-cap-c-0001')).rejects.toThrow('insufficient credit balance');
      expect(await balance(db, concurrent)).toBe(0);
      expect((await db.query<any>('select count(*)::integer as count from public.downloads where user_id=$1', [concurrent])).rows[0].count).toBe(2);
    } finally {
      await db.close();
    }
  }, 180_000);
});
