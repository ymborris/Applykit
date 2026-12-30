import React, { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('React', React);

const hook = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));

vi.mock('@/lib/use-paid-export', () => ({
  usePaidExport: () => hook.value,
}));

import { PaidExportButton } from '@/components/paid-export-button';

describe('paid export confirmation recovery', () => {
  it('keeps billing and Pass links visible when a confirmed quote becomes insufficient', () => {
    const getOutput = async () => ({ blob: new Blob(['cv'], { type: 'application/pdf' }), filename: 'cv.pdf' });
    const request = { tool: 'cv-export' as const, confirmBeforeCharge: true, getOutput };
    hook.value = {
      session: { access_token: 'test-token' },
      pending: null,
      confirmation: {
        key: 'stale-quote-key',
        request,
        quote: {
          tool: 'cv-export', label: 'CV download', authorizationType: 'credit', creditCost: 1,
          balance: 1, balanceAfter: null, sufficient: false, unitCount: 1,
        },
      },
      busy: false,
      error: 'Authorization found insufficient credits.',
      notice: '',
      exportPaid: vi.fn(),
      cancelConfirmation: vi.fn(),
    };

    const html = renderToString(createElement(PaidExportButton, {
      tool: 'cv-export', label: 'Download CV', confirmBeforeCharge: true, getOutput,
    }));

    expect(html).toContain('Insufficient credits — nothing charged.');
    expect(html).toContain('buy credits');
    expect(html).toContain('Job-Search Pass');
    expect(html.match(/href="\/billing"/g)).toHaveLength(2);
    expect(html).not.toContain('Confirm &amp; download');
  });

  it('labels an email-access entitlement without calling it a Job-Search Pass', () => {
    const getOutput = async () => ({ blob: new Blob(['cv'], { type: 'application/pdf' }), filename: 'cv.pdf' });
    const request = { tool: 'cv-export' as const, confirmBeforeCharge: true, getOutput };
    hook.value = {
      session: { access_token: 'test-token' }, pending: null,
      confirmation: {
        key: 'email-access-key', request,
        quote: {
          tool: 'cv-export', label: 'CV download', authorizationType: 'entitlement',
          creditCost: 1, chargeCreditCost: 0, balance: 0, balanceAfter: 0,
          sufficient: true, unitCount: 1, passType: 'email-access:cv-export',
        },
      },
      busy: false, error: '', notice: '', exportPaid: vi.fn(), cancelConfirmation: vi.fn(),
    };
    const html = renderToString(createElement(PaidExportButton, {
      tool: 'cv-export', label: 'Download CV', confirmBeforeCharge: true, getOutput,
    }));
    expect(html).toContain('email access');
    expect(html).toContain('no credits charged');
    expect(html).not.toContain('Job-Search Pass');
  });

  it('labels Seller Pro coverage without calling it a Job-Search Pass', () => {
    const getOutput = async () => ({ blob: new Blob(['seller'], { type: 'application/zip' }), filename: 'seller.zip' });
    const request = { tool: 'seller-pack' as const, confirmBeforeCharge: true, getOutput };
    hook.value = {
      session: { access_token: 'test-token' }, pending: null,
      confirmation: {
        key: 'seller-pro-key', request,
        quote: {
          tool: 'seller-pack', label: 'Seller Studio pack', authorizationType: 'entitlement',
          creditCost: 1, chargeCreditCost: 0, balance: 0, balanceAfter: 0,
          sufficient: true, unitCount: 1, passType: 'seller-pro',
        },
      },
      busy: false, error: '', notice: '', exportPaid: vi.fn(), cancelConfirmation: vi.fn(),
    };
    const html = renderToString(createElement(PaidExportButton, {
      tool: 'seller-pack', label: 'Download Seller pack', confirmBeforeCharge: true, getOutput,
    }));
    expect(html).toContain('Covered by Seller Pro');
    expect(html).toContain('Included with Seller Pro');
    expect(html).not.toContain('Job-Search Pass');
  });
});
