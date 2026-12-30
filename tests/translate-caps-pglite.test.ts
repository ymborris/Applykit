import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const owner = '11111111-1111-4111-8111-111111111111';
const generalUser = '22222222-2222-4222-8222-222222222222';
const fallbackUser = '33333333-3333-4333-8333-333333333333';

function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
function value<T>(result: { rows: unknown[] }, key: string): T {
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`Missing ${key}`);
  return json<T>(row[key]);
}

describe('Translate & Text pass-cap database policy', () => {
  it('quotes without writes, selects General first, and falls back to credits at cap exhaustion', async () => {
    const db = new PGlite();
    try {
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
      for (const [id, email] of [[owner, 'owner@example.test'], [generalUser, 'general@example.test'], [fallbackUser, 'fallback@example.test']]) {
        await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
      }
      await db.query("insert into public.admins(user_id,role) values($1,'owner')", [owner]);
      await db.query("select public.apply_credit_entry($1,100,'test','test',null,'cap-test-credit-general')", [generalUser]);
      await db.query("select public.apply_credit_entry($1,100,'test','test',null,'cap-test-credit-fallback')", [fallbackUser]);
      async function as(user: string, sql: string) {
        await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${user}'::uuid $$;`);
        return db.query(sql);
      }
      await as(owner, `select public.set_translate_block_provider_control('active','passed',0.30,1,'{"cost_spike_passed":"true","layout_sample_reviewed":"true"}'::jsonb,100)`);
      await db.query(`insert into public.entitlements(user_id,product_pass_type,starts_at,ends_at,status) values
        ($1,'general-pass',now(),now()+interval '90 days','active'),
        ($1,'job-search-pass',now(),now()+interval '30 days','active'),
        ($2,'job-search-pass',now(),now()+interval '30 days','active')`, [generalUser, fallbackUser]);

      const quote = value<Record<string, unknown>>(await as(generalUser, `select public.reserve_translate_block_v3('${generalUser}'::uuid,10001,null,true)`), 'reserve_translate_block_v3');
      expect(quote).toMatchObject({ characterCount: 10001, blocks: 2, creditCost: 2, authorizationType: 'entitlement', passType: 'general-pass' });
      const quoteUsage = await db.query('select count(*)::integer as count from public.pass_cap_usage');
      expect(value<number>(quoteUsage, 'count')).toBe(0);

      const generalReservation = value<Record<string, unknown>>(await as(generalUser, `select public.reserve_translate_block_v3('${generalUser}'::uuid,10000,'general-reserve-0001',false)`), 'reserve_translate_block_v3');
      expect(generalReservation).toMatchObject({ authorizationType: 'entitlement', passType: 'general-pass', blocks: 1, chargeCreditCost: 0 });
      const generalUsage = await db.query('select used_blocks from public.pass_cap_usage where user_id=$1 and pass_type=$2', [generalUser, 'general-pass']);
      expect(generalUsage.rows[0]).toMatchObject({ used_blocks: 1 });

      const firstJob = value<Record<string, unknown>>(await as(fallbackUser, `select public.reserve_translate_block_v3('${fallbackUser}'::uuid,60000,'job-reserve-0001',false)`), 'reserve_translate_block_v3');
      expect(firstJob).toMatchObject({ authorizationType: 'entitlement', passType: 'job-search-pass', blocks: 6 });
      const fallback = value<Record<string, unknown>>(await as(fallbackUser, `select public.reserve_translate_block_v3('${fallbackUser}'::uuid,1,'fallback-reserve-0001',false)`), 'reserve_translate_block_v3');
      expect(fallback).toMatchObject({ authorizationType: 'credit', passType: null, capFallback: true, ledgerReason: 'pass_cap_fallback', creditCost: 1 });
      const ledger = await db.query("select entry_type,reason from public.credit_ledger where idempotency_key='download_reserved:'||(select id::text from public.downloads where idempotency_key='fallback-reserve-0001')");
      expect(ledger.rows[0]).toMatchObject({ entry_type: 'download', reason: 'pass_cap_fallback' });
      const jobUsage = await db.query('select used_blocks from public.pass_cap_usage where user_id=$1 and pass_type=$2', [fallbackUser, 'job-search-pass']);
      expect(jobUsage.rows[0]).toMatchObject({ used_blocks: 6 });
    } finally { await db.close(); }
  }, 120_000);
});
