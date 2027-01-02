import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translateBatchFingerprint } from '@/lib/server/translate-batch';

const owner = '11111111-1111-4111-8111-111111111111';
const recipient = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';

function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}

function rowValue<T>(result: { rows: unknown[] }, key: string): T {
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`Missing ${key} result row`);
  return json<T>(row[key]);
}

describe('Translate batch database regression', () => {
  it('replays only identical completed content and cleans up claims', async () => {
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
      for (const [id, email] of [[owner, 'owner@example.test'], [recipient, 'recipient@example.test'], [other, 'other@example.test']]) {
        await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
      }
      await db.query("insert into public.admins(user_id,role) values($1,'owner')", [owner]);
      await db.query("select public.apply_credit_entry($1,30,'test','test',null,'translate-regression-credit')", [recipient]);

      async function as(user: string, sql: string) {
        await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${user}'::uuid $$;`);
        return db.query(sql);
      }

      await expect(as(recipient, `select public.reserve_download_v2('${recipient}'::uuid,'translate-pdf',null,'locked-translate-0001',1,60)`))
        .rejects.toThrow('not available');
      await expect(as(owner, `select public.set_provider_unit_control('translate-pdf','active','passed',0.40,2,'{"cost_spike_passed":"true"}'::jsonb,100)`))
        .rejects.toThrow('layout sample');
      await as(owner, `select public.set_provider_unit_control('translate-pdf','active','passed',0.40,2,'{"cost_spike_passed":"true","layout_sample_reviewed":"true"}'::jsonb,100)`);

      const reservedResult = await as(recipient, `select public.reserve_download_v2('${recipient}'::uuid,'translate-pdf',null,'translate-regression-0001',1,60)`);
      const reserved = rowValue<{ downloadId: string; creditCost: number }>(reservedResult, 'reserve_download_v2');
      expect(reserved.creditCost).toBe(12);
      const downloadId = reserved.downloadId;
      const sourcePages = Array.from({ length: 60 }, (_, index) => `source page ${index + 1}`);
      const firstPages = sourcePages.slice(0, 50);
      const firstHash = translateBatchFingerprint({ startPage: 1, pages: firstPages, targetLanguage: 'French', inputCount: 60 });
      const claimSqlFor = (user: string, start: number, count: number, hash: string) =>
        `select public.claim_translate_batch('${user}'::uuid,'${downloadId}'::uuid,${start},${count},60,'${hash}')`;
      const claimSql = (start: number, count: number, hash: string) => claimSqlFor(recipient, start, count, hash);

      const firstClaim = rowValue<{ batchId: string; cached: boolean }>(await as(recipient, claimSql(1, 50, firstHash)), 'claim_translate_batch');
      expect(firstClaim.cached).toBe(false);
      const translated = firstPages.map((_, index) => `translated page ${index + 1}`);
      await db.query('select public.complete_translate_batch($1::uuid,$2::uuid,$3::jsonb)', [firstClaim.batchId, recipient, JSON.stringify(translated)]);

      const replay = rowValue<{ cached: boolean; pages: string[] }>(await as(recipient, claimSql(1, 50, firstHash)), 'claim_translate_batch');
      expect(replay.cached).toBe(true);
      expect(replay.pages).toEqual(translated);
      const changedHash = translateBatchFingerprint({ startPage: 1, pages: [...firstPages.slice(0, -1), 'changed'], targetLanguage: 'French', inputCount: 60 });
      await expect(as(recipient, claimSql(1, 50, changedHash))).rejects.toThrow('payload changed');
      await expect(as(recipient, claimSql(50, 1, 'c'.repeat(64)))).rejects.toThrow('batches overlap');
      await expect(as(other, claimSqlFor(other, 1, 50, firstHash))).rejects.toThrow('provider download reservation not found');

      const secondHash = translateBatchFingerprint({ startPage: 51, pages: sourcePages.slice(50), targetLanguage: 'French', inputCount: 60 });
      const secondClaim = rowValue<{ batchId: string; cached: boolean }>(await as(recipient, claimSql(51, 10, secondHash)), 'claim_translate_batch');
      expect(secondClaim.cached).toBe(false);
      await db.query('select public.complete_translate_batch($1::uuid,$2::uuid,$3::jsonb)', [secondClaim.batchId, recipient, JSON.stringify(sourcePages.slice(50).map((_, index) => `translated page ${index + 51}`))]);
      await db.query('select public.complete_provider_unit_usage($1::uuid,$2::uuid)', [downloadId, recipient]);
      const remaining = await db.query('select count(*)::integer as count from public.translate_batches where download_id=$1', [downloadId]);
      expect(rowValue<number>(remaining, 'count')).toBe(0);
      await expect(as(recipient, claimSql(1, 50, firstHash))).rejects.toThrow('no longer active');

      const releaseResult = await as(recipient, `select public.reserve_download_v2('${recipient}'::uuid,'translate-pdf',null,'translate-release-0001',1,1)`);
      const release = rowValue<{ downloadId: string }>(releaseResult, 'reserve_download_v2');
      const releaseHash = translateBatchFingerprint({ startPage: 1, pages: ['one page'], targetLanguage: 'French', inputCount: 1 });
      const releaseClaim = rowValue<{ batchId: string }>(await as(recipient, `select public.claim_translate_batch('${recipient}'::uuid,'${release.downloadId}'::uuid,1,1,1,'${releaseHash}')`), 'claim_translate_batch');
      await db.query('select public.complete_translate_batch($1::uuid,$2::uuid,$3::jsonb)', [releaseClaim.batchId, recipient, JSON.stringify(['une page'])]);
      await db.query('select public.release_provider_unit_usage($1::uuid,$2::uuid)', [release.downloadId, recipient]);
      const releasedBatches = await db.query('select count(*)::integer as count from public.translate_batches where download_id=$1', [release.downloadId]);
      expect(rowValue<number>(releasedBatches, 'count')).toBe(0);
      await db.query('select public.release_download($1::uuid,$2::uuid)', [release.downloadId, recipient]);
    } finally {
      await db.close();
    }
  }, 120_000);
});
