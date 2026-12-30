import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const owner = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
const ipHash = 'b'.repeat(64);

function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
function resultValue<T>(result: { rows: unknown[] }, key: string): T {
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`Missing ${key}`);
  return json<T>(row[key]);
}

describe('Translate & Text v3 database compensation', () => {
  it('guards completion, reverses reservations, and releases preview/glossary state', async () => {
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
        if (file === '20261228000014_translate_text_and_pass_caps.sql') {
          // Rehearse an upgrade from the earlier local integer-returning draft,
          // not just a fresh chain with no pre-existing function signature.
          await db.exec("create function public.claim_translate_preview(uuid, text) returns integer language sql as 'select 1'");
        }
        await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8').replace(/create extension if not exists pgcrypto;/g, ''));
      }
      for (const [id, email] of [[owner, 'owner@example.test'], [user, 'user@example.test'], [other, 'other@example.test']]) {
        await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
      }
      await db.query("insert into public.admins(user_id,role) values($1,'owner')", [owner]);
      await db.query("select public.apply_credit_entry($1,100,'test','test',null,'v3-test-credit')", [user]);
      await db.query("select public.apply_credit_entry($1,100,'test','test',null,'v3-other-credit')", [other]);
      async function as(actor: string, sql: string) {
        await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${actor}'::uuid $$;`);
        return db.query(sql);
      }
      await as(owner, `select public.set_translate_block_provider_control('active','passed',0.30,1,'{"cost_spike_passed":"true","layout_sample_reviewed":"true"}'::jsonb,100)`);

      // Bound retries replay only the identical request hash.
      const boundQuote = resultValue<{ quote: boolean }>(await as(user, `select public.reserve_translate_block_v3_bound('${user}'::uuid,10000,null,true,'${'e'.repeat(64)}')`), 'reserve_translate_block_v3_bound');
      expect(boundQuote.quote).toBe(true);
      const bound = resultValue<{ downloadId: string }>(await as(user, `select public.reserve_translate_block_v3_bound('${user}'::uuid,10000,'v3-bound-0001',false,'${'e'.repeat(64)}')`), 'reserve_translate_block_v3_bound');
      const boundReplay = resultValue<{ downloadId: string }>(await as(user, `select public.reserve_translate_block_v3_bound('${user}'::uuid,10000,'v3-bound-0001',false,'${'e'.repeat(64)}')`), 'reserve_translate_block_v3_bound');
      expect(boundReplay.downloadId).toBe(bound.downloadId);
      await expect(as(user, `select public.reserve_translate_block_v3_bound('${user}'::uuid,10000,'v3-bound-0001',false,'${'f'.repeat(64)}')`)).rejects.toThrow('different source');
      await db.query('select public.release_download($1::uuid,$2::uuid)', [bound.downloadId, user]);

      // A download cannot be consumed before its provider job has completed.
      const reserved = resultValue<{ downloadId: string }>(await as(user, `select public.reserve_translate_block_v3('${user}'::uuid,10000,'v3-complete-0001',false)`), 'reserve_translate_block_v3');
      const claim = resultValue<{ jobId: string }>(await as(user, `select public.claim_translate_block_job('${user}'::uuid,'${reserved.downloadId}'::uuid,'${'a'.repeat(64)}',10000)`), 'claim_translate_block_job');
      await expect(as(user, `select public.complete_download('${reserved.downloadId}'::uuid,'${user}'::uuid)`)).rejects.toThrow('not completed');
      await db.query('select public.complete_translate_block_job($1::uuid,$2::uuid,$3::text)', [claim.jobId, user, 'bonjour']);
      expect(resultValue<boolean>(await as(user, `select public.complete_download('${reserved.downloadId}'::uuid,'${user}'::uuid)`), 'complete_download')).toBe(true);

      // Releasing a pass reservation returns its blocks and removes the job.
      await db.query("insert into public.entitlements(user_id,product_pass_type,starts_at,ends_at,status) values($1,'job-search-pass',now(),now()+interval '30 days','active')", [user]);
      const capReserved = resultValue<{ downloadId: string }>(await as(user, `select public.reserve_translate_block_v3('${user}'::uuid,10000,'v3-cap-release-0001',false)`), 'reserve_translate_block_v3');
      await db.query('select public.claim_translate_block_job($1::uuid,$2::uuid,$3::text,$4::integer)', [user, capReserved.downloadId, 'c'.repeat(64), 10000]);
      await db.query('select public.release_translate_block_job($1::uuid,$2::uuid)', [capReserved.downloadId, user]);
      await db.query('select public.release_download($1::uuid,$2::uuid)', [capReserved.downloadId, user]);
      const capUsage = await db.query('select used_blocks from public.pass_cap_usage where user_id=$1 and pass_type=$2', [user, 'job-search-pass']);
      expect(capUsage.rows[0]).toMatchObject({ used_blocks: 0 });
      const releasedJobs = await db.query('select count(*)::integer as count from public.translate_block_jobs where download_id=$1', [capReserved.downloadId]);
      expect(resultValue<number>(releasedJobs, 'count')).toBe(0);

      // A failed credit reservation is refunded with an explicit ledger entry.
      const otherInitialBalance = await db.query('select current_balance from public.credit_balances where user_id=$1', [other]);
      const creditReserved = resultValue<{ downloadId: string }>(await as(other, `select public.reserve_translate_block_v3('${other}'::uuid,10000,'v3-credit-release-0001',false)`), 'reserve_translate_block_v3');
      await db.query('select public.claim_translate_block_job($1::uuid,$2::uuid,$3::text,$4::integer)', [other, creditReserved.downloadId, 'd'.repeat(64), 10000]);
      await db.query('select public.release_translate_block_job($1::uuid,$2::uuid)', [creditReserved.downloadId, other]);
      await db.query('select public.release_download($1::uuid,$2::uuid)', [creditReserved.downloadId, other]);
      const otherBalance = await db.query('select current_balance from public.credit_balances where user_id=$1', [other]);
      expect(otherBalance.rows[0]).toEqual(otherInitialBalance.rows[0]);
      const refund = await db.query("select entry_type from public.credit_ledger where user_id=$1 and entry_type='download_release'", [other]);
      expect(refund.rows).toHaveLength(1);

      // Preview claims return a JSON usage id/remaining count and can be rolled back.
      const preview = resultValue<{ usageId: string; remaining: number }>(await as(user, `select public.claim_translate_preview('${user}'::uuid,'${ipHash}')`), 'claim_translate_preview');
      expect(preview.remaining).toBe(2);
      await as(user, `select public.save_translate_glossary('${user}'::uuid,'[{"source":"ApplyKit","target":"AppliKit"},"Brand"]'::jsonb,'["SKU-ABC-123"]'::jsonb)`);
      const glossary = await db.query('select terms,do_not_translate from public.translate_glossaries where user_id=$1', [user]);
      const glossaryRow = glossary.rows[0] as { terms: unknown; do_not_translate: unknown };
      expect(json(glossaryRow.terms)).toEqual([{ source: 'ApplyKit', target: 'AppliKit' }, 'Brand']);
      expect(json(glossaryRow.do_not_translate)).toEqual(['SKU-ABC-123']);
      await db.query('select public.release_translate_free($1::uuid,$2::uuid,$3::text)', [preview.usageId, user, ipHash]);
      const previewRows = await db.query('select count(*)::integer as count from public.translate_free_usage where id=$1', [preview.usageId]);
      expect(resultValue<number>(previewRows, 'count')).toBe(0);
      await expect(as(user, `select public.save_translate_glossary('${user}'::uuid,'[{"source":"","target":"x"}]'::jsonb,'[]'::jsonb)`)).rejects.toThrow('glossary entries');
    } finally { await db.close(); }
  }, 120_000);
});
