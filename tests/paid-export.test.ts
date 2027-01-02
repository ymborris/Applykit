import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  quote: vi.fn(),
  complete: vi.fn(),
  release: vi.fn(),
  download: vi.fn(),
}));

vi.mock('@/lib/use-supabase-session', () => ({
  useSupabaseSession: () => ({ session: { access_token: 'test-token' } }),
}));
vi.mock('@/lib/image', () => ({ downloadBlob: mocks.download }));
vi.mock('@/lib/download-authorization', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/download-authorization')>();
  return {
    ...actual,
    authorizeDownload: mocks.authorize,
    quoteDownload: mocks.quote,
    completeDownload: mocks.complete,
    releaseDownload: mocks.release,
  };
});

import { DownloadAuthorizationError } from '@/lib/download-authorization';
import { usePaidExport, type PaidExportRequest } from '@/lib/use-paid-export';

function renderHook() {
  const api: { current: ReturnType<typeof usePaidExport> | null } = { current: null };
  function Harness() {
    api.current = usePaidExport();
    return null;
  }
  renderToString(createElement(Harness));
  if (!api.current) throw new Error('The paid-export hook did not render.');
  return api.current;
}

const reserved = {
  downloadId: '00000000-0000-4000-8000-000000000001',
  status: 'reserved' as const,
  authorizationType: 'credit' as const,
  balance: 0,
  creditCost: 1,
  unitCount: 1,
};

describe('paid export retries', () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.quote.mockReset();
    mocks.complete.mockReset();
    mocks.release.mockReset();
    mocks.download.mockReset();
    mocks.complete.mockResolvedValue({ ok: true });
  });

  it('reuses the idempotency key when an authorization response is lost', async () => {
    const api = renderHook();
    const request: PaidExportRequest = {
      tool: 'niche-report',
      revision: 'reviewed-report-v1',
      getOutput: async () => ({ blob: new Blob(['report'], { type: 'application/pdf' }), filename: 'report.pdf' }),
    };
    mocks.authorize
      .mockRejectedValueOnce(new TypeError('network response lost'))
      .mockResolvedValueOnce(reserved);

    expect(await api.exportPaid(request)).toBe(false);
    expect(await api.exportPaid(request)).toBe(true);

    expect(mocks.authorize).toHaveBeenCalledTimes(2);
    const firstKey = mocks.authorize.mock.calls[0][1].idempotencyKey;
    const secondKey = mocks.authorize.mock.calls[1][1].idempotencyKey;
    expect(secondKey).toBe(firstKey);
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('reuses a consumed report reservation without releasing or charging it again', async () => {
    const api = renderHook();
    const request: PaidExportRequest = {
      tool: 'niche-report', revision: 'reviewed-report-v1',
      getOutput: async () => ({ blob: new Blob(['report'], { type: 'application/pdf' }), filename: 'report.pdf' }),
    };
    mocks.authorize.mockResolvedValue({ ...reserved, status: 'consumed', cached: true });

    expect(await api.exportPaid(request)).toBe(true);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('clears a cached bundle pending reservation without releasing it', async () => {
    const api = renderHook();
    const bundleId = '00000000-0000-4000-8000-000000000009';
    const request: PaidExportRequest = {
      tool: 'application-bundle-export', revision: 'cached-bundle-v1',
      getOutput: async () => { throw new Error('ZIP generation failed before download'); },
    };
    mocks.authorize.mockResolvedValue({
      ...reserved, downloadId: bundleId, bundleId, status: 'consumed', cached: true,
      creditCost: 2, chargeCreditCost: 0, authorizationType: 'entitlement',
    });

    expect(await api.exportPaid(request)).toBe(false);
    expect(await api.releasePending()).toBe(true);
    expect(mocks.release).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('quotes before charging and generates the CV only after confirmation', async () => {
    const api = renderHook();
    const getOutput = vi.fn(async () => ({ blob: new Blob(['cv'], { type: 'application/pdf' }), filename: 'cv.pdf' }));
    const request: PaidExportRequest = {
      tool: 'cv-export', revision: 'cv-v1', confirmBeforeCharge: true, documentName: 'CV', getOutput,
    };
    mocks.quote.mockResolvedValue({
      tool: 'cv-export', label: 'CV download', authorizationType: 'credit', creditCost: 1,
      balance: 1, balanceAfter: 0, sufficient: true, unitCount: 1,
    });
    mocks.authorize.mockResolvedValue(reserved);

    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.quote).toHaveBeenCalledTimes(1);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(getOutput).not.toHaveBeenCalled();

    expect(await api.exportPaid(request)).toBe(true);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(getOutput).toHaveBeenCalledTimes(1);
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledTimes(1);
  });

  it('authorizes the parent bundle before generating its two-document ZIP', async () => {
    const api = renderHook();
    const bundleId = '00000000-0000-4000-8000-000000000002';
    const getOutput = vi.fn(async () => ({ blob: new Blob(['zip'], { type: 'application/zip' }), filename: 'bundle.zip' }));
    const request: PaidExportRequest = {
      tool: 'application-bundle-export', revision: 'bundle-v1', confirmBeforeCharge: true,
      documentName: 'CV + cover-letter ZIP', getOutput,
    };
    mocks.quote.mockResolvedValue({
      tool: 'application-bundle-export', label: 'CV + cover-letter ZIP', authorizationType: 'credit',
      creditCost: 2, chargeCreditCost: 2, balance: 2, balanceAfter: 0, sufficient: true,
      unitCount: 1, documentCount: 2,
    });
    mocks.authorize.mockResolvedValue({
      ...reserved, downloadId: bundleId, bundleId, downloadIds: [
        '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004',
      ], creditCost: 2, chargeCreditCost: 2, balance: 0,
    });

    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(getOutput).not.toHaveBeenCalled();
    expect(await api.exportPaid(request)).toBe(true);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(getOutput).toHaveBeenCalledTimes(1);
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledWith('test-token', bundleId, bundleId);
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('keeps the confirmation recovery path when authorization returns 402', async () => {
    const api = renderHook();
    const request: PaidExportRequest = {
      tool: 'cv-export', revision: 'cv-stale-quote', confirmBeforeCharge: true,
      getOutput: async () => ({ blob: new Blob(['cv'], { type: 'application/pdf' }), filename: 'cv.pdf' }),
    };
    mocks.quote.mockResolvedValue({
      tool: 'cv-export', label: 'CV download', authorizationType: 'credit', creditCost: 1,
      balance: 1, balanceAfter: 0, sufficient: true, unitCount: 1,
    });
    mocks.authorize.mockRejectedValue(new DownloadAuthorizationError('insufficient credit balance', 402));

    expect(await api.exportPaid(request)).toBe(false);
    expect(await api.exportPaid(request)).toBe(false);
    // The stale confirmation is now insufficient, so it cannot authorize again
    // or hide the billing/Pass recovery UI behind a fresh quote.
    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.quote).toHaveBeenCalledTimes(1);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(mocks.download).not.toHaveBeenCalled();

    api.cancelConfirmation();
    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.quote).toHaveBeenCalledTimes(2);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
  });

  it('does not authorize or generate when the quote has insufficient credits', async () => {
    const api = renderHook();
    const getOutput = vi.fn();
    const request: PaidExportRequest = {
      tool: 'cover-letter-export', revision: 'cover-v1', confirmBeforeCharge: true, getOutput,
    };
    mocks.quote.mockResolvedValue({
      tool: 'cover-letter-export', label: 'Cover letter download', authorizationType: 'credit', creditCost: 1,
      balance: 0, balanceAfter: null, sufficient: false, unitCount: 1,
    });

    expect(await api.exportPaid(request)).toBe(false);
    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(getOutput).not.toHaveBeenCalled();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('releases a reserved document when generation fails', async () => {
    const api = renderHook();
    const request: PaidExportRequest = {
      tool: 'cv-export', revision: 'cv-v1', confirmBeforeCharge: true,
      getOutput: async () => { throw new Error('generation failed'); },
    };
    mocks.quote.mockResolvedValue({
      tool: 'cv-export', label: 'CV download', authorizationType: 'credit', creditCost: 1,
      balance: 1, balanceAfter: 0, sufficient: true, unitCount: 1,
    });
    mocks.authorize.mockResolvedValue(reserved);
    mocks.release.mockResolvedValue({ ok: true });

    expect(await api.exportPaid(request)).toBe(false);
    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('releases a failed bundle through its parent reservation', async () => {
    const api = renderHook();
    const bundleId = '00000000-0000-4000-8000-000000000005';
    const request: PaidExportRequest = {
      tool: 'application-bundle-export', revision: 'bundle-v2', confirmBeforeCharge: true,
      getOutput: async () => { throw new Error('ZIP generation failed'); },
    };
    mocks.quote.mockResolvedValue({
      tool: 'application-bundle-export', label: 'CV + cover-letter ZIP', authorizationType: 'credit',
      creditCost: 2, chargeCreditCost: 2, balance: 2, balanceAfter: 0, sufficient: true,
      unitCount: 1, documentCount: 2,
    });
    mocks.authorize.mockResolvedValue({
      ...reserved, downloadId: bundleId, bundleId, creditCost: 2, chargeCreditCost: 2, balance: 0,
    });
    mocks.release.mockResolvedValue({ ok: true });

    expect(await api.exportPaid(request)).toBe(false);
    expect(await api.exportPaid(request)).toBe(false);
    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledWith('test-token', bundleId, bundleId);
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('retries a lost bundle completion without regenerating or reserving again', async () => {
    const api = renderHook();
    const bundleId = '00000000-0000-4000-8000-000000000006';
    const getOutput = vi.fn(async () => ({ blob: new Blob(['zip'], { type: 'application/zip' }), filename: 'bundle.zip' }));
    const request: PaidExportRequest = {
      tool: 'application-bundle-export', revision: 'bundle-completion-retry', confirmBeforeCharge: true,
      documentName: 'CV + cover-letter ZIP', getOutput,
    };
    mocks.quote.mockResolvedValue({
      tool: 'application-bundle-export', label: 'CV + cover-letter ZIP', authorizationType: 'credit',
      creditCost: 2, chargeCreditCost: 2, balance: 2, balanceAfter: 0, sufficient: true,
      unitCount: 1, documentCount: 2,
    });
    mocks.authorize.mockResolvedValue({
      ...reserved, downloadId: bundleId, bundleId, creditCost: 2, chargeCreditCost: 2, balance: 0,
      downloadIds: ['00000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000008'],
    });
    mocks.complete
      .mockRejectedValueOnce(new TypeError('completion response lost'))
      .mockResolvedValueOnce({ ok: true });

    expect(await api.exportPaid(request)).toBe(false); // quote only
    expect(await api.exportPaid(request)).toBe(false); // download started; completion failed
    expect(await api.exportPaid(request)).toBe(true); // reuse output and complete again

    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(getOutput).toHaveBeenCalledTimes(1);
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledTimes(2);
    expect(mocks.complete).toHaveBeenNthCalledWith(2, 'test-token', bundleId, bundleId);
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('resumes a cached consumed bundle after a lost completion response', async () => {
    const api = renderHook();
    const bundleId = '00000000-0000-4000-8000-000000000010';
    const getOutput = vi.fn(async () => ({ blob: new Blob(['zip'], { type: 'application/zip' }), filename: 'bundle.zip' }));
    const request: PaidExportRequest = {
      tool: 'application-bundle-export', revision: 'cached-completion-retry', confirmBeforeCharge: true,
      documentName: 'CV + cover-letter ZIP', getOutput,
    };
    mocks.quote.mockResolvedValue({
      tool: 'application-bundle-export', label: 'CV + cover-letter ZIP', authorizationType: 'entitlement',
      creditCost: 2, chargeCreditCost: 0, balance: 1, balanceAfter: 1, sufficient: true,
      unitCount: 1, documentCount: 2,
    });
    mocks.authorize.mockResolvedValue({
      ...reserved, downloadId: bundleId, bundleId, status: 'consumed', cached: true,
      authorizationType: 'entitlement', creditCost: 2, chargeCreditCost: 0, balance: 1,
    });
    mocks.complete
      .mockRejectedValueOnce(new TypeError('completion response lost'))
      .mockResolvedValueOnce({ ok: true });

    expect(await api.exportPaid(request)).toBe(false); // quote only
    expect(await api.exportPaid(request)).toBe(false); // cached download started; completion failed
    expect(await api.exportPaid(request)).toBe(true); // resume the consumed reservation

    expect(mocks.authorize).toHaveBeenCalledTimes(1);
    expect(getOutput).toHaveBeenCalledTimes(1);
    expect(mocks.download).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledTimes(2);
    expect(mocks.release).not.toHaveBeenCalled();
  });
});
