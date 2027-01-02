import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const owner = '11111111-1111-4111-8111-111111111111';
const buyer = '22222222-2222-4222-8222-222222222222';
const insufficientBuyer = '33333333-3333-4333-8333-333333333333';
const repurchaseBuyer = '44444444-4444-4444-8444-444444444444';

const products = [
  { sku: 'credits_single', sandboxSku: 'sandbox_photo_credit', type: 'credits', quantity: 1, days: null, passType: null, price: 2.99 },
  { sku: 'credits_starter', sandboxSku: 'sandbox_credits_starter', type: 'credits', quantity: 5, days: null, passType: null, price: 4.99 },
  { sku: 'credits_creator', sandboxSku: 'sandbox_credits_creator', type: 'credits', quantity: 20, days: null, passType: null, price: 14.99 },
  { sku: 'job_search_pass_30d', sandboxSku: 'sandbox_job_search_pass', type: 'entitlement', quantity: 0, days: 30, passType: 'job-search-pass', price: 7.99 },
  { sku: 'student_pass_90d', sandboxSku: 'sandbox_student_pass_90d', type: 'entitlement', quantity: 0, days: 90, passType: 'student-pass', price: 14.99 },
  { sku: 'all_access_pass_90d', sandboxSku: 'sandbox_all_access_pass_90d', type: 'entitlement', quantity: 0, days: 90, passType: 'general-pass', price: 24.99 },
] as const;

function parse<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}

describe('six-SKU PayPal sandbox fulfillment', () => {
  it('runs checkout, verified webhook, and grant for every SKU without duplicate grants', async () => {
    const db = new PGlite();
    let sequence = 0;
    const nextUuid = () => `10000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;
    const balance = async (userId: string) => {
      const result = await db.query<any>('select current_balance from public.credit_balances where user_id=$1', [userId]);
      return Number(result.rows[0]?.current_balance ?? 0);
    };
    const as = async (userId: string, sql: string) => {
      await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${userId}'::uuid $$;`);
      return db.query<any>(sql);
    };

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
      for (const [id, email] of [
        [owner, 'owner@example.test'],
        [buyer, 'buyer@example.test'],
        [insufficientBuyer, 'insufficient@example.test'],
        [repurchaseBuyer, 'repurchase@example.test'],
      ]) {
        await db.query<any>('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
      }
      await db.query<any>("insert into public.admins(user_id,role) values($1,'owner')", [owner]);

      const realSkus = products.map((product) => `'${product.sku}'`).join(',');
      const pending = await db.query<any>(`select sku,active,catalog_status,approved_at,approved_by from public.credit_products where sku in (${realSkus}) order by sku`);
      expect(pending.rows).toHaveLength(6);
      expect(pending.rows.every((row) => row.active === false && row.catalog_status === 'draft' && row.approved_at === null && row.approved_by === null)).toBe(true);
      const sandboxRows = await db.query<any>("select sku,active,price from public.credit_products where is_sandbox and sku in ('sandbox_photo_credit','sandbox_credits_starter','sandbox_credits_creator','sandbox_job_search_pass','sandbox_student_pass_90d','sandbox_all_access_pass_90d')");
      expect(sandboxRows.rows).toHaveLength(6);
      expect(sandboxRows.rows.every((row) => row.active === true && Number(row.price) === 0)).toBe(true);

      // This is a disposable PGlite owner approval, not a remote mutation.
      await as(owner, 'select public.approve_live_paypal_catalog()');
      const approved = await db.query<any>(`select sku,active,catalog_status,approved_by from public.credit_products where sku in (${realSkus}) order by sku`);
      expect(approved.rows).toHaveLength(6);
      expect(approved.rows.every((row) => row.active === true && row.catalog_status === 'approved' && row.approved_by === owner)).toBe(true);
      const anchors = await db.query<any>("select sku,active from public.credit_products where sku in ('pdf_image_plus_monthly','pdf_image_plus_yearly','seller_pro_monthly','seller_pro_yearly')");
      expect(anchors.rows.every((row) => row.active === false)).toBe(true);

      async function checkout(product: (typeof products)[number], userId = buyer) {
        const purchaseId = nextUuid();
        const orderId = `ORDER-${sequence}`;
        const key = `six-sku-${product.sku}-${sequence}`;
        await db.query<any>(
          'select public.create_provider_checkout($1::uuid,$2::uuid,$3::text,$4::text,$5::text,true)',
          [purchaseId, userId, product.sku, key, 'paypal:sandbox'],
        );
        await db.query<any>('select public.attach_provider_checkout($1::uuid,$2::uuid,$3::text,null)', [purchaseId, userId, orderId]);
        await db.query<any>('select public.record_provider_capture($1::uuid,$2::uuid,$3::text,$4::text,$5::text)', [purchaseId, userId, 'paypal:sandbox', `CAPTURE-${sequence}`, orderId]);
        const purchase = (await db.query<any>('select id,amount,currency,status,product_snapshot from public.purchases where id=$1', [purchaseId])).rows[0];
        expect(Number(purchase.amount)).toBe(product.price);
        expect(purchase.currency).toBe('USD');
        expect(purchase.status).toBe('pending');
        expect(parse<Record<string, unknown>>(purchase.product_snapshot).sku).toBe(product.sku);
        return { purchaseId, orderId, key };
      }

      async function mockCheckout(product: (typeof products)[number]) {
        const purchaseId = nextUuid();
        const orderId = `MOCK-ORDER-${sequence}`;
        const key = `mock-six-sku-${product.sku}-${sequence}`;
        await db.query<any>(
          'select public.create_provider_checkout($1::uuid,$2::uuid,$3::text,$4::text,$5::text,false)',
          [purchaseId, buyer, product.sandboxSku, key, 'sandbox'],
        );
        await db.query<any>('select public.attach_provider_checkout($1::uuid,$2::uuid,$3::text,null)', [purchaseId, buyer, orderId]);
        await db.query<any>('select public.record_provider_capture($1::uuid,$2::uuid,$3::text,$4::text,$5::text)', [purchaseId, buyer, 'sandbox', `MOCK-CAPTURE-${sequence}`, orderId]);
        const purchase = (await db.query<any>('select amount,status,product_snapshot from public.purchases where id=$1', [purchaseId])).rows[0];
        expect(Number(purchase.amount)).toBe(0);
        expect(purchase.status).toBe('pending');
        expect(parse<Record<string, unknown>>(purchase.product_snapshot).sku).toBe(product.sandboxSku);
        return { purchaseId, orderId };
      }

      async function webhook(
        purchaseId: string,
        orderId: string,
        eventId: string,
        provider = 'paypal:sandbox',
        method = 'paypal_native_webhook',
      ) {
        const verification = JSON.stringify({
          status: 'verified', provider, method, event_id: eventId,
        });
        await db.query<any>(
          'select public.fulfill_purchase_verified($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::jsonb,$8::jsonb)',
          [purchaseId, provider, eventId, 'paid', null, orderId, '{}', verification],
        );
      }

      let generalFirstExpiry: Date | null = null;
      for (const [index, product] of products.entries()) {
        const { purchaseId, orderId } = await checkout(product);
        const before = await balance(buyer);
        const eventId = `six-sku-event-${index}`;
        await webhook(purchaseId, orderId, eventId);
        const after = await balance(buyer);
        if (product.type === 'credits') expect(after).toBe(before + product.quantity);
        const purchase = (await db.query<any>('select status from public.purchases where id=$1', [purchaseId])).rows[0];
        expect(purchase.status).toBe('paid');
        if (product.type === 'entitlement') {
          const entitlement = (await db.query<any>('select product_pass_type,starts_at,ends_at,status from public.entitlements where purchase_id=$1', [purchaseId])).rows[0];
          expect(entitlement.product_pass_type).toBe(product.passType);
          expect(entitlement.status).toBe('active');
          expect(new Date(entitlement.ends_at).getTime() - new Date(entitlement.starts_at).getTime()).toBe(product.days! * 24 * 60 * 60 * 1000);
          expect((await db.query<any>('select count(*)::integer as count from public.subscriptions where purchase_id=$1', [purchaseId])).rows[0].count).toBe(0);
          if (product.sku === 'all_access_pass_90d') generalFirstExpiry = new Date(entitlement.ends_at);
        }
        // Concurrent exact duplicates are idempotent and cannot grant twice.
        await Promise.all([webhook(purchaseId, orderId, eventId), webhook(purchaseId, orderId, eventId)]);
        expect(await balance(buyer)).toBe(after);
        if (product.type === 'entitlement') {
          expect((await db.query<any>('select count(*)::integer as count from public.entitlements where purchase_id=$1', [purchaseId])).rows[0].count).toBe(1);
        }
      }

      // The no-network mock catalog has exactly six zero-price counterparts.
      // HMAC verification is the mock webhook path; PayPal REST remains the
      // native-webhook path tested above and is never simulated remotely.
      for (const [index, product] of products.entries()) {
        const { purchaseId, orderId } = await mockCheckout(product);
        const before = await balance(buyer);
        const eventId = `mock-six-sku-event-${index}`;
        await webhook(purchaseId, orderId, eventId, 'sandbox', 'hmac_webhook');
        const after = await balance(buyer);
        if (product.type === 'credits') expect(after).toBe(before + product.quantity);
        if (product.type === 'entitlement') {
          const entitlement = (await db.query<any>('select product_pass_type,status from public.entitlements where purchase_id=$1', [purchaseId])).rows[0];
          expect(entitlement).toMatchObject({ product_pass_type: product.passType, status: 'active' });
        }
        await webhook(purchaseId, orderId, eventId, 'sandbox', 'hmac_webhook');
        expect(await balance(buyer)).toBe(after);
      }

      // The mock General pass is also a real repurchase of the same pass type;
      // use its resulting expiry as the base for the next PayPal repurchase.
      const latestGeneral = (await db.query<any>(
        "select ends_at from public.entitlements where user_id=$1 and product_pass_type='general-pass' and status='active' order by ends_at desc limit 1",
        [buyer],
      )).rows[0];
      generalFirstExpiry = new Date(latestGeneral.ends_at);

      // A same-pass repurchase extends from the existing expiry, not from now.
      const general = products.find((product) => product.sku === 'all_access_pass_90d')!;
      const second = await checkout(general);
      await webhook(second.purchaseId, second.orderId, 'general-repurchase-event');
      const generalSecond = (await db.query<any>('select starts_at,ends_at from public.entitlements where purchase_id=$1', [second.purchaseId])).rows[0];
      expect(new Date(generalSecond.starts_at).getTime()).toBe(generalFirstExpiry!.getTime());
      expect(new Date(generalSecond.ends_at).getTime() - generalFirstExpiry!.getTime()).toBe(90 * 24 * 60 * 60 * 1000);

      // Two different pending repurchases for a user with no existing pass
      // serialize on the pass key: the second starts at the first expiry.
      const passA = await checkout(general, repurchaseBuyer);
      const passB = await checkout(general, repurchaseBuyer);
      await Promise.all([
        webhook(passA.purchaseId, passA.orderId, 'concurrent-general-a'),
        webhook(passB.purchaseId, passB.orderId, 'concurrent-general-b'),
      ]);
      const concurrentPeriods = (await db.query<any>(
        'select starts_at,ends_at,status from public.entitlements where user_id=$1 and product_pass_type=$2 order by starts_at',
        [repurchaseBuyer, 'general-pass'],
      )).rows;
      expect(concurrentPeriods).toHaveLength(2);
      expect(new Date(concurrentPeriods[1].starts_at).getTime()).toBe(new Date(concurrentPeriods[0].ends_at).getTime());
      expect(new Date(concurrentPeriods[1].ends_at).getTime() - new Date(concurrentPeriods[0].ends_at).getTime()).toBe(90 * 24 * 60 * 60 * 1000);
      expect(concurrentPeriods.every((period) => period.status === 'active')).toBe(true);

      // Inactive anchors still reject checkout, even after the six are approved.
      await expect(db.query<any>(
        'select public.create_provider_checkout($1::uuid,$2::uuid,$3::text,$4::text,$5::text,true)',
        [nextUuid(), buyer, 'seller_pro_monthly', 'anchor-must-stay-locked', 'paypal:sandbox'],
      )).rejects.toThrow('product not found');

      // Even a hand-built pending fixture cannot turn an inactive anchor into
      // a grant through the verified fulfillment RPC.
      const anchorId = nextUuid();
      await db.query<any>(
        `insert into public.purchases
          (id,user_id,sku,amount,currency,status,provider,idempotency_key,product_snapshot)
         values ($1,$2,'seller_pro_monthly',12.99,'USD','pending','paypal:sandbox',$3,$4::jsonb)`,
        [anchorId, buyer, 'anchor-fulfillment-fixture', JSON.stringify({
          sku: 'seller_pro_monthly', product_type: 'entitlement', credit_quantity: 0,
          interval_days: 30, pass_type: 'seller-pro', price: 12.99, currency: 'USD',
        })],
      );
      const anchorBalance = await balance(buyer);
      await expect(webhook(anchorId, 'ANCHOR-ORDER', 'anchor-event')).rejects.toThrow('inactive anchor');
      expect((await db.query<any>('select status from public.purchases where id=$1', [anchorId])).rows[0].status).toBe('pending');
      expect((await db.query<any>('select count(*)::integer as count from public.entitlements where purchase_id=$1', [anchorId])).rows[0].count).toBe(0);
      expect(await balance(buyer)).toBe(anchorBalance);

      // A paid export with no pass and no remaining balance is rejected atomically.
      await as(insufficientBuyer, `select public.reserve_download_v2('${insufficientBuyer}'::uuid,'cv-export',null,'insufficient-first-0001',1,null)`);
      expect(await balance(insufficientBuyer)).toBe(0);
      await expect(as(insufficientBuyer, `select public.reserve_download_v2('${insufficientBuyer}'::uuid,'cv-export',null,'insufficient-second-0001',1,null)`)).rejects.toThrow('insufficient credit balance');
    } finally {
      await db.close();
    }
  }, 180_000);
});
