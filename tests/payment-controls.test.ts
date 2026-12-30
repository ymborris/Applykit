import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { assertPlatformPaymentControls, getPlatformPaymentControls } from '@/lib/server/payment-controls';

function clientWith(data: Record<string, unknown> | null, error: { message: string } | null = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data, error });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  return { client: { from } as unknown as SupabaseClient, maybeSingle };
}

const enabled = {
  front_end_payments_enabled: true,
  credits_enabled: true,
  netlify_monitoring_enabled: true,
  updated_at: null,
  updated_by: null,
};

describe('owner-controlled front-end payment switches', () => {
  it('reads the single ApplyKit control row', async () => {
    const { client, maybeSingle } = clientWith(enabled);
    await expect(getPlatformPaymentControls(client)).resolves.toEqual(enabled);
    expect(maybeSingle).toHaveBeenCalledOnce();
  });

  it('blocks all new checkout when front-end payments are disabled', async () => {
    const { client } = clientWith({ ...enabled, front_end_payments_enabled: false });
    await expect(assertPlatformPaymentControls(client)).rejects.toThrow('Front-end payments are disabled');
  });

  it('blocks credit purchases independently while allowing pass checkout', async () => {
    const { client } = clientWith({ ...enabled, credits_enabled: false });
    await expect(assertPlatformPaymentControls(client, true)).rejects.toThrow('Credit purchases are disabled');
    await expect(assertPlatformPaymentControls(client, false)).resolves.toMatchObject({ credits_enabled: false });
  });

  it('fails closed when the migration/control row is unavailable', async () => {
    const { client } = clientWith(null);
    await expect(getPlatformPaymentControls(client)).rejects.toThrow('not configured');
    const { client: errorClient } = clientWith(null, { message: 'relation missing' });
    await expect(getPlatformPaymentControls(errorClient)).rejects.toThrow('migration');
  });
});
