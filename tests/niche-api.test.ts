import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock('@/lib/server-supabase', () => ({
  getRequestUser: mocks.getUser,
  getServerSupabase: () => ({ rpc: mocks.rpc }),
}));

import { GET as exportGet } from '@/app/api/niche/export/route';
import { POST as customPost } from '@/app/api/niche/custom/route';
import { POST as unlockPost } from '@/app/api/niche/unlock/route';
import { PUT as plannerPut } from '@/app/api/niche/planner/route';
import { buildReportSet, normalizeNicheConstraints, reportKeyFor } from '@/lib/server/niche-research';
import { defaultNicheConstraints } from '@/lib/niche-types';

const user = { id: '11111111-1111-4111-8111-111111111111' };
const input = normalizeNicheConstraints(defaultNicheConstraints);
const report = buildReportSet(input)!;
const reportKey = reportKeyFor(input);

function request(url: string, body: unknown, method = 'POST') {
  return new Request(url, {
    method,
    headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.getUser.mockReset();
  mocks.getUser.mockResolvedValue(user);
});

describe('authenticated Niche Finder API boundaries', () => {
  it('generates the full report on the server and passes a single idempotency key to the atomic RPC', async () => {
    mocks.rpc.mockResolvedValue({ data: { report, alreadyUnlocked: false }, error: null });
    const body = { constraints: input, reportKey, fallback: false, idempotencyKey: 'unlock-api-test' };
    const response = await unlockPost(request('http://local/api/niche/unlock', body));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('unlock_niche_launch_reports', expect.objectContaining({
      p_user_id: user.id, p_report_key: reportKey, p_idempotency_key: 'unlock-api-test', p_custom_request_id: null,
    }));
    const rpcInput = mocks.rpc.mock.calls[0][1];
    expect(rpcInput.p_report.niches).toHaveLength(3);
    expect(JSON.stringify(body)).not.toContain('plannerTemplate');
  });

  it('uses a read-only quote before the atomic unlock and keeps the same request key', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { quote: true, sufficient: true, creditCost: 1, reportKey }, error: null });
    const body = { action: 'quote', constraints: input, reportKey, fallback: false, idempotencyKey: 'unlock-quote-test' };
    const response = await unlockPost(request('http://local/api/niche/unlock', body));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('quote_niche_launch_reports', expect.objectContaining({
      p_user_id: user.id, p_report_key: reportKey, p_report: report,
    }));
    expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty('p_idempotency_key');

    mocks.rpc.mockResolvedValueOnce({ data: { report, alreadyUnlocked: false }, error: null });
    const confirmed = await unlockPost(request('http://local/api/niche/unlock', { ...body, action: 'unlock' }));
    expect(confirmed.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('unlock_niche_launch_reports', expect.objectContaining({
      p_idempotency_key: 'unlock-quote-test',
    }));
  });

  it('requires a recorded custom request before allowing a fallback unlock', async () => {
    const customRequest = 'A printable craft organizer for beginners';
    const key = reportKeyFor(input, true, customRequest);
    const response = await unlockPost(request('http://local/api/niche/unlock', {
      constraints: input, reportKey: key, fallback: true, customRequest, customRequestId: 'not-a-uuid', idempotencyKey: 'unlock-custom-test',
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects a custom brief on an ordinary unlock instead of bypassing the custom flow', async () => {
    const customRequest = 'fashion';
    const response = await unlockPost(request('http://local/api/niche/unlock', {
      constraints: input, reportKey: reportKeyFor(input, false, customRequest), fallback: false,
      customRequest, idempotencyKey: 'unlock-custom-bypass-test',
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('passes the rate-limited custom request ID through both custom and unlock routes', async () => {
    const customRequest = 'A printable craft organizer for beginners';
    const key = reportKeyFor(input, true, customRequest);
    const customId = '99999999-9999-4999-8999-999999999999';
    mocks.rpc
      .mockResolvedValueOnce({ data: { id: customId, createdAt: new Date().toISOString(), rateRemaining: 4 }, error: null })
      .mockResolvedValueOnce({ data: { report: buildReportSet(input, { allowFallback: true, customRequest }), alreadyUnlocked: false }, error: null });
    const customResponse = await customPost(request('http://local/api/niche/custom', {
      constraints: input, customRequest, idempotencyKey: 'custom-api-test',
    }));
    expect(customResponse.status).toBe(200);
    expect(mocks.rpc.mock.calls[0][0]).toBe('create_niche_custom_request');
    expect(mocks.rpc.mock.calls[0][1].p_report_key).toBe(key);
    const unlockResponse = await unlockPost(request('http://local/api/niche/unlock', {
      constraints: input, reportKey: key, fallback: true, customRequest, customRequestId: customId, idempotencyKey: 'unlock-custom-api-test',
    }));
    expect(unlockResponse.status).toBe(200);
    expect(mocks.rpc.mock.calls[1][1].p_custom_request_id).toBe(customId);
  });

  it('maps insufficient credit to a denial without a charge message', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'insufficient credit balance' } });
    const response = await unlockPost(request('http://local/api/niche/unlock', {
      constraints: input, reportKey, fallback: false, idempotencyKey: 'unlock-poor-api-test',
    }));
    expect(response.status).toBe(402);
    expect((await response.json()).error).toContain('Nothing was charged');
  });

  it('rejects malformed planner progress before calling the database', async () => {
    const planner = report.niches[0].plannerTemplate;
    const response = await plannerPut(request('http://local/api/niche/planner', {
      reportKey, nicheId: report.niches[0].id, planner: { ...planner, daily: planner.daily.slice(0, 6) },
    }, 'PUT'));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('exports a PDF only from the account-owned database report payload', async () => {
    mocks.rpc.mockResolvedValue({ data: { report, planners: [] }, error: null });
    const response = await exportGet(new Request(`http://local/api/niche/export?reportKey=${reportKey}`, {
      headers: { Authorization: 'Bearer test-token' },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect(mocks.rpc).toHaveBeenCalledWith('get_niche_launch_report', { p_user_id: user.id, p_report_key: reportKey });
  });
});
