import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PAYPAL_ORDER_PRODUCT_CODES } from '@/src/lib/pricing';
import type { ProductCatalogRow } from '@/src/lib/product-catalog';

/**
 * Server catalog env contract (staging /pricing regression):
 * - missing server env -> "not configured" unavailable message (names only)
 * - present canonical env (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) -> rows
 * - the catalog is read with the SERVICE-ROLE key only; the anon/publishable
 *   key is never used as a server fallback
 * - legacy aliases (APPLYKIT_*, NEXT_PUBLIC_SUPABASE_URL) still work
 * - the sanitized config log reports present=yes/no per NAME, never values
 */

const FAKE_URL = 'https://fake-project.supabase.co';
const FAKE_SERVICE_KEY = 'fake-service-role-key-DO-NOT-LOG';
const FAKE_ANON_KEY = 'fake-anon-key-DO-NOT-LOG';

const ENV_NAMES = [
  'SUPABASE_URL',
  'APPLYKIT_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'APPLYKIT_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
] as const;

const draftRow = {
  sku: 'credits_single',
  name: 'Single credit',
  credit_quantity: 1,
  price: '2.99',
  currency: 'USD',
  active: false,
  is_sandbox: false,
  product_type: 'credits',
  pass_type: null,
  interval_days: null,
  sort_order: 10,
  catalog_status: 'draft',
  approved_at: null,
  approved_by: null,
} as unknown as ProductCatalogRow;

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  calls: [] as string[],
  rows: [] as unknown[],
  queryError: null as { message: string } | null,
}));

vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));

function fakeSupabaseClient() {
  const chain: Record<string, unknown> = {};
  const record = (label: string) => (...args: unknown[]) => {
    mocks.calls.push(`${label}(${args.map((arg) => JSON.stringify(arg)).join(',')})`);
    return chain;
  };
  chain.select = record('select');
  chain.in = record('in');
  chain.eq = record('eq');
  chain.order = record('order');
  chain.then = (resolve: (value: unknown) => void) => {
    resolve(mocks.queryError ? { data: null, error: mocks.queryError } : { data: mocks.rows, error: null });
  };
  return {
    from: (table: string) => {
      mocks.calls.push(`from(${JSON.stringify(table)})`);
      return chain;
    },
  };
}

function setEnv(values: Record<string, string>): void {
  for (const name of ENV_NAMES) delete process.env[name];
  for (const [name, value] of Object.entries(values)) process.env[name] = value;
}

let infoSpy: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  vi.resetModules();
  mocks.createClient.mockReset();
  mocks.calls.length = 0;
  mocks.rows = [draftRow];
  mocks.queryError = null;
  mocks.createClient.mockImplementation(() => fakeSupabaseClient());
  infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
  setEnv({});
});

afterEach(() => {
  infoSpy.mockRestore();
  setEnv({});
});

describe('server Supabase env resolution', () => {
  it('missing env -> unavailable message naming the missing vars (names only), no client created', async () => {
    const { getServerSupabase } = await import('@/lib/server-supabase');
    let message = '';
    try {
      getServerSupabase();
    } catch (caught) {
      message = caught instanceof Error ? caught.message : String(caught);
      expect(caught).toMatchObject({ status: 503 });
    }
    expect(message).toContain('ApplyKit server Supabase is not configured.');
    expect(message).toContain('Missing: SUPABASE_URL');
    expect(message).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('never falls back to the anon/publishable key for the server client', async () => {
    setEnv({
      NEXT_PUBLIC_SUPABASE_URL: FAKE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: FAKE_ANON_KEY,
      SUPABASE_ANON_KEY: FAKE_ANON_KEY,
    });
    const { getServerSupabase } = await import('@/lib/server-supabase');
    expect(() => getServerSupabase()).toThrow(/not configured/);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('canonical names (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) -> service-role client and catalog rows returned', async () => {
    setEnv({ SUPABASE_URL: FAKE_URL, SUPABASE_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY });
    const { getServerSupabase } = await import('@/lib/server-supabase');
    const { getProductCatalog } = await import('@/lib/server/product-catalog');

    const client = getServerSupabase() as unknown as SupabaseClient;
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(mocks.createClient).toHaveBeenCalledWith(
      FAKE_URL,
      FAKE_SERVICE_KEY,
      expect.objectContaining({ auth: expect.objectContaining({ persistSession: false }) }),
    );

    // Draft rows are returned as-is: the query filters only by sku list and
    // is_sandbox, so the service-role read past RLS is what matters.
    const rows = await getProductCatalog(client, 'real');
    expect(rows).toEqual([draftRow]);
    expect(rows[0].catalog_status).toBe('draft');
    expect(mocks.calls[0]).toBe('from("credit_products")');
    expect(mocks.calls.some((call) => call.startsWith('in('))).toBe(true);
    expect(mocks.calls.join(' ')).toContain(JSON.stringify([...PAYPAL_ORDER_PRODUCT_CODES]));
    expect(mocks.calls).toContain('eq("is_sandbox",false)');
  });

  it('legacy aliases still work: APPLYKIT_* only, and NEXT_PUBLIC_SUPABASE_URL + APPLYKIT_SERVICE_ROLE_KEY', async () => {
    const serverSupabase = await import('@/lib/server-supabase');
    setEnv({ APPLYKIT_SUPABASE_URL: FAKE_URL, APPLYKIT_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY });
    expect(serverSupabase.getServerSupabase()).toBeTruthy();
    expect(mocks.createClient).toHaveBeenCalledWith(FAKE_URL, FAKE_SERVICE_KEY, expect.anything());

    vi.resetModules();
    mocks.createClient.mockClear();
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: FAKE_URL, APPLYKIT_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY });
    const fresh = await import('@/lib/server-supabase');
    expect(fresh.getServerSupabase()).toBeTruthy();
    expect(mocks.createClient).toHaveBeenCalledWith(FAKE_URL, FAKE_SERVICE_KEY, expect.anything());
  });

  it('catalog query errors propagate instead of returning rows', async () => {
    setEnv({ SUPABASE_URL: FAKE_URL, SUPABASE_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY });
    mocks.queryError = { message: 'Invalid API key' };
    const { getServerSupabase } = await import('@/lib/server-supabase');
    const { getProductCatalog } = await import('@/lib/server/product-catalog');
    await expect(
      getProductCatalog(getServerSupabase() as unknown as SupabaseClient, 'real'),
    ).rejects.toMatchObject({ message: 'Invalid API key' });
  });
});

describe('sanitized config status log', () => {
  it('reports present=yes/no per NAME and never logs values', async () => {
    const { serverSupabaseEnvStatus, formatServerSupabaseEnvStatus, logServerSupabaseEnvStatus } =
      await import('@/lib/server-supabase');
    const env = {
      SUPABASE_URL: FAKE_URL,
      SUPABASE_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: FAKE_ANON_KEY,
    };
    expect(serverSupabaseEnvStatus(env)).toEqual({
      SUPABASE_URL: true,
      APPLYKIT_SUPABASE_URL: false,
      NEXT_PUBLIC_SUPABASE_URL: false,
      SUPABASE_SERVICE_ROLE_KEY: true,
      APPLYKIT_SERVICE_ROLE_KEY: false,
    });

    const logged: string[] = [];
    const line = logServerSupabaseEnvStatus(env, (message) => logged.push(message));
    expect(line).toContain('[applykit:config]');
    expect(line).toContain('SUPABASE_URL=yes');
    expect(line).toContain('APPLYKIT_SUPABASE_URL=no');
    expect(line).toContain('SUPABASE_SERVICE_ROLE_KEY=yes');
    expect(line).toContain('APPLYKIT_SERVICE_ROLE_KEY=no');
    expect(logged).toEqual([line]);
    for (const secret of [FAKE_URL, FAKE_SERVICE_KEY, FAKE_ANON_KEY]) {
      expect(line).not.toContain(secret);
      expect(formatServerSupabaseEnvStatus(env)).not.toContain(secret);
    }
  });

  it('getServerSupabase emits the sanitized startup log once, without values', async () => {
    setEnv({ SUPABASE_URL: FAKE_URL, SUPABASE_SERVICE_ROLE_KEY: FAKE_SERVICE_KEY });
    const { getServerSupabase } = await import('@/lib/server-supabase');
    getServerSupabase();
    getServerSupabase();
    const logged = infoSpy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(logged).toContain('[applykit:config]');
    expect(logged).toContain('SUPABASE_URL=yes');
    expect(logged).toContain('SUPABASE_SERVICE_ROLE_KEY=yes');
    expect(logged).not.toContain(FAKE_SERVICE_KEY);
    expect(logged).not.toContain(FAKE_URL);
    expect(infoSpy.mock.calls).toHaveLength(1);
  });
});
