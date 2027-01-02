import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const owner = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';
const unconfirmed = '44444444-4444-4444-8444-444444444444';

function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
function value<T>(result: { rows: unknown[] }, key: string): T {
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`Missing ${key}`);
  return json<T>(row[key]);
}

describe('confirmed owner all-tools database policy', () => {
  it('keeps owner access free while ordinary users retain credit and pass behavior', async () => {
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
      for (const [id, email, confirmed] of [
        [owner, 'owner@example.test', true],
        [user, 'user@example.test', true],
        [unconfirmed, 'unconfirmed@example.test', false],
      ] as const) {
        await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,$3)', [id, email, confirmed ? new Date() : null]);
      }
      await db.query("insert into public.admins(user_id,role) values($1,'owner'),($2,'owner')", [owner, unconfirmed]);
      await db.query("select public.apply_credit_entry($1,10,'test','test',null,'owner-test-user-credit')", [user]);
      await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${owner}'::uuid $$;`);

      const isOwner = async (id: string) => value<boolean>(await db.query('select public.is_owner_user($1::uuid)', [id]), 'is_owner_user');
      expect(await isOwner(owner)).toBe(true);
      expect(await isOwner(user)).toBe(false);
      expect(await isOwner(unconfirmed)).toBe(false);

      const quote = async (id: string, tool: string) => value<Record<string, unknown>>(await db.query(
        'select public.quote_download_v2($1::uuid,$2::text,null,1,null)', [id, tool],
      ), 'quote_download_v2');
      const reserve = async (id: string, tool: string, key: string) => value<Record<string, unknown>>(await db.query(
        'select public.reserve_download_v2($1::uuid,$2::text,null,$3::text,1,null)', [id, tool, key],
      ), 'reserve_download_v2');
      const balance = async (id: string) => {
        const result = await db.query(
          'select coalesce((select current_balance from public.credit_balances where user_id=$1),0) as balance', [id],
        );
        return Number((result.rows[0] as Record<string, unknown> | undefined)?.balance);
      };

      const ledgerCount = async (id: string) => {
        const result = await db.query(
          'select count(*)::integer as count from public.credit_ledger where user_id=$1', [id],
        );
        return Number((result.rows[0] as Record<string, unknown> | undefined)?.count);
      };

      const userOpeningBalance = await balance(user);
      const ownerOpeningBalance = await balance(owner);
      const ownerOpeningLedger = await ledgerCount(owner);

      // Owner quotes and retries do not change the opening balance or ledger.
      expect(await quote(owner, 'cv-export')).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0, sufficient: true });
      const ownerCv = await reserve(owner, 'cv-export', 'owner-cv-0001');
      expect(ownerCv).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0, sufficient: true });
      expect(await reserve(owner, 'cv-export', 'owner-cv-0001')).toMatchObject({ downloadId: ownerCv.downloadId, authorizationType: 'free' });
      expect(await balance(owner)).toBe(ownerOpeningBalance);
      expect(await ledgerCount(owner)).toBe(ownerOpeningLedger);

      // The same RPC still charges an ordinary user exactly once.
      expect(await quote(user, 'cv-export')).toMatchObject({ authorizationType: 'credit', chargeCreditCost: 1, sufficient: true });
      const userCv = await reserve(user, 'cv-export', 'user-cv-0001');
      expect(userCv).toMatchObject({ authorizationType: 'credit', chargeCreditCost: 1 });
      expect(await balance(user)).toBe(userOpeningBalance - 1);
      await db.query('select public.release_download($1::uuid,$2::uuid)', [userCv.downloadId, user]);
      expect(await balance(user)).toBe(userOpeningBalance);

      // The specialized Niche flow persists the free authorization without a debit.
      const reportKey = 'a'.repeat(32);
      const report = { reportKey, niches: [{}, {}, {}], fallback: false };
      const nicheQuote = value<Record<string, unknown>>(await db.query(
        'select public.quote_niche_launch_reports($1::uuid,$2::text,$3::jsonb,$4::jsonb,null)',
        [owner, reportKey, '{}', JSON.stringify(report)],
      ), 'quote_niche_launch_reports');
      expect(nicheQuote).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0, sufficient: true });
      const nicheUnlock = value<Record<string, unknown>>(await db.query(
        'select public.unlock_niche_launch_reports($1::uuid,$2::text,$3::text,$4::jsonb,$5::jsonb,null)',
        [owner, reportKey, 'owner-niche-0001', '{}', JSON.stringify(report)],
      ), 'unlock_niche_launch_reports');
      expect(nicheUnlock).toMatchObject({ authorizationType: 'free', creditCost: 0, status: 'consumed' });
      expect(await balance(owner)).toBe(ownerOpeningBalance);
      expect(await ledgerCount(owner)).toBe(ownerOpeningLedger);

      // Bundle parent and child reservations share the same zero-charge contract.
      const bundleQuote = value<Record<string, unknown>>(await db.query(
        'select public.quote_application_bundle_v2($1::uuid)', [owner],
      ), 'quote_application_bundle_v2');
      expect(bundleQuote).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0, sufficient: true });
      const ownerBundle = value<Record<string, unknown>>(await db.query(
        'select public.reserve_application_bundle_v2($1::uuid,$2::text,false)', [owner, 'owner-bundle-0001'],
      ), 'reserve_application_bundle_v2');
      expect(ownerBundle).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0, sufficient: true });
      expect(await balance(owner)).toBe(ownerOpeningBalance);
      expect(await ledgerCount(owner)).toBe(ownerOpeningLedger);
      const bundleChildren = await db.query(
        'select authorization_type, pass_type from public.downloads where user_id=$1 and tool in ($2::text,$3::text)',
        [owner, 'cv-export', 'cover-letter-export'],
      );
      expect(bundleChildren.rows).toEqual(expect.arrayContaining([
        { authorization_type: 'free', pass_type: 'owner' },
        { authorization_type: 'free', pass_type: 'owner' },
      ]));

      // Ordinary bundle reservations still charge two credits in total.
      const userBundle = value<Record<string, unknown>>(await db.query(
        'select public.reserve_application_bundle_v2($1::uuid,$2::text,false)', [user, 'user-bundle-0001'],
      ), 'reserve_application_bundle_v2');
      expect(userBundle).toMatchObject({ authorizationType: 'credit', chargeCreditCost: 2 });
      expect(await balance(user)).toBe(userOpeningBalance - 2);

      // Provider safety remains mandatory; activation does not change owner charges.
      await expect(db.query('select public.reserve_translate_block_v3($1::uuid,10000,null,true)', [owner])).rejects.toThrow();
      await db.query("select public.set_translate_block_provider_control('active','passed',0.30,1,'{\"cost_spike_passed\":\"true\",\"layout_sample_reviewed\":\"true\"}'::jsonb,100)");
      const translateQuote = value<Record<string, unknown>>(await db.query(
        'select public.reserve_translate_block_v3($1::uuid,10000,null,true)', [owner],
      ), 'reserve_translate_block_v3');
      expect(translateQuote).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0, sufficient: true });
      const ownerTranslate = value<Record<string, unknown>>(await db.query(
        'select public.reserve_translate_block_v3($1::uuid,10000,$2::text,false)', [owner, 'owner-translate-0001'],
      ), 'reserve_translate_block_v3');
      expect(ownerTranslate).toMatchObject({ authorizationType: 'free', chargeCreditCost: 0 });
      const claim = value<Record<string, unknown>>(await db.query(
        'select public.claim_translate_block_job($1::uuid,$2::uuid,$3::text,10000)',
        [owner, ownerTranslate.downloadId, 'a'.repeat(64)],
      ), 'claim_translate_block_job');
      expect(claim.jobId).toBeTruthy();
      expect(await balance(owner)).toBe(ownerOpeningBalance);
      expect(await ledgerCount(owner)).toBe(ownerOpeningLedger);

      const userTranslate = value<Record<string, unknown>>(await db.query(
        'select public.reserve_translate_block_v3($1::uuid,10000,$2::text,false)', [user, 'user-translate-0001'],
      ), 'reserve_translate_block_v3');
      expect(userTranslate).toMatchObject({ authorizationType: 'credit', chargeCreditCost: 1 });
      expect(await balance(user)).toBe(userOpeningBalance - 3);

      // A role alone never unlocks an output that has not been implemented.
      await expect(reserve(owner, 'ai-background-full', 'owner-ai-0001')).rejects.toThrow('not available');
    } finally {
      await db.close();
    }
  }, 180_000);
});
