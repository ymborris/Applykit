import { describe, expect, it, vi } from 'vitest';
import {
  getPaymentProvider,
  getPayPalConfig,
  PayPalRestProvider,
} from '@/lib/server/payment-providers';
import {
  getEmailConfig,
  getEmailProvider,
  MockEmailProvider,
  ResendEmailProvider,
} from '@/lib/server/email-providers';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function asFetch(mock: ReturnType<typeof vi.fn>) {
  return mock as unknown as typeof fetch;
}

const checkoutInput = {
  amount: '9.99',
  currency: 'usd',
  reference: 'purchase-1',
  idempotencyKey: 'checkout-key',
  returnUrl: 'https://applykit.example/return',
  cancelUrl: 'https://applykit.example/cancel',
};

describe('payment provider framework', () => {
  it('fails closed when live PayPal is requested', () => {
    expect(() => getPaymentProvider({ PAYMENT_PROVIDER: 'paypal', PAYPAL_MODE: 'live' }))
      .toThrow('Live PayPal is not enabled');
  });

  it('uses a no-network mock by default', async () => {
    const fetchMock = vi.fn();
    const provider = getPaymentProvider({}, asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    const capture = await provider.captureCheckout({ providerReference: checkout.providerReference });
    expect(checkout.provider).toBe('sandbox');
    expect(checkout.checkoutUrl).toBeNull();
    expect(capture.status).toBe('paid');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires sandbox REST credentials without making a request', () => {
    const fetchMock = vi.fn();
    expect(() => getPaymentProvider({
      PAYMENT_PROVIDER: 'paypal',
      PAYPAL_MODE: 'sandbox',
      PAYPAL_TRANSPORT: 'rest',
    }, asFetch(fetchMock))).toThrow('PayPal sandbox credentials are not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses only PayPal sandbox endpoints for REST orders and capture', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        purchase_units: [{ reference_id: 'purchase-1', custom_id: 'purchase-1', amount: { currency_code: 'USD', value: '9.99' } }],
        links: [{ rel: 'approve', href: 'https://sandbox.paypal.com/approve' }],
      }))
      .mockResolvedValueOnce(jsonResponse({ status: 'COMPLETED' }));
    const config = getPayPalConfig({
      PAYPAL_MODE: 'sandbox',
      PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'sandbox-client',
      PAYPAL_CLIENT_SECRET: 'sandbox-secret',
    });
    const provider = new PayPalRestProvider(config, asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    const capture = await provider.captureCheckout({ providerReference: 'ORDER-1' });

    expect(checkout.checkoutUrl).toBe('https://sandbox.paypal.com/approve');
    expect(capture.status).toBe('paid');
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'https://api-m.sandbox.paypal.com/v1/oauth2/token',
      'https://api-m.sandbox.paypal.com/v2/checkout/orders',
      'https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER-1/capture',
    ]);
    const createInit = fetchMock.mock.calls[1][1] as RequestInit;
    const body = JSON.parse(createInit.body as string) as { intent: string; purchase_units: Array<{ amount: { currency_code: string; value: string } }> };
    expect(body.intent).toBe('CAPTURE');
    expect(body).not.toHaveProperty('subscription');
    expect(body).not.toHaveProperty('billing_cycle');
    expect(body.purchase_units[0].amount).toEqual({ currency_code: 'USD', value: '9.99' });
  });
  it('re-reads the order authoritatively when a live account returns a minimal create response', async () => {
    // Reported live behavior: status CREATED, links present, but no
    // purchase_units echo. Verification must use the server-side GET.
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        status: 'CREATED',
        links: [{ rel: 'approve', href: 'https://www.paypal.com/approve' }],
      }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        status: 'CREATED',
        purchase_units: [{ reference_id: 'default', custom_id: 'purchase-1', amount: { currency_code: 'USD', value: '9.99' } }],
        links: [{ rel: 'approve', href: 'https://www.paypal.com/approve' }],
      }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'live', PAYPAL_TRANSPORT: 'rest', ALLOW_LIVE_PAYMENTS: 'true',
      PAYPAL_LIVE_CLIENT_ID: 'live-client', PAYPAL_LIVE_CLIENT_SECRET: 'live-secret',
    }), asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    expect(checkout.providerReference).toBe('ORDER-1');
    expect(checkout.checkoutUrl).toBe('https://www.paypal.com/approve');
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'https://api-m.paypal.com/v1/oauth2/token',
      'https://api-m.paypal.com/v2/checkout/orders',
      'https://api-m.paypal.com/v2/checkout/orders/ORDER-1',
    ]);
    const createInit = fetchMock.mock.calls[1][1] as RequestInit;
    const createHeaders = new Headers(createInit.headers);
    expect(createHeaders.get('Prefer')).toBeNull();
    expect(createHeaders.get('PayPal-Request-Id')).toBe(checkoutInput.idempotencyKey);
  });

  it('surfaces the PayPal status, error name, and debug_id when a request fails', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        name: 'INVALID_CLIENT', message: 'Client authentication failed', debug_id: 'dbg-123',
      }), { status: 401, headers: { 'Content-Type': 'application/json' } }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'live', PAYPAL_TRANSPORT: 'rest', ALLOW_LIVE_PAYMENTS: 'true',
      PAYPAL_LIVE_CLIENT_ID: 'live-client', PAYPAL_LIVE_CLIENT_SECRET: 'wrong-secret',
    }), asFetch(fetchMock));
    await expect(provider.createCheckout(checkoutInput)).rejects.toThrow(
      'PayPal live authentication failed (HTTP 401; INVALID_CLIENT: Client authentication failed; debug_id=dbg-123).',
    );
  });

  it('proceeds to checkout when the live gateway refuses the order re-read', async () => {
    // The create response and the GET re-read both lack units; checkout must
    // still start, with capture-time verification remaining the money gate.
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-2',
        status: 'CREATED',
        links: [{ rel: 'approve', href: 'https://www.paypal.com/approve' }],
      }))
      .mockResolvedValueOnce(new Response('gateway hiccup', { status: 500 }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'live', PAYPAL_TRANSPORT: 'rest', ALLOW_LIVE_PAYMENTS: 'true',
      PAYPAL_LIVE_CLIENT_ID: 'live-client', PAYPAL_LIVE_CLIENT_SECRET: 'live-secret',
    }), asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    expect(checkout.providerReference).toBe('ORDER-2');
    expect(checkout.checkoutUrl).toBe('https://www.paypal.com/approve');
  });

  it('accepts the PayPal echo when reference_id is normalized but custom_id matches', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        purchase_units: [{ reference_id: 'default', custom_id: 'purchase-1', amount: { currency_code: 'USD', value: '9.99' } }],
        links: [{ rel: 'approve', href: 'https://sandbox.paypal.com/approve' }],
      }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'sandbox', PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'client', PAYPAL_CLIENT_SECRET: 'secret',
    }), asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    expect(checkout.providerReference).toBe('ORDER-1');
  });

  it('accepts money values returned as JSON numbers without loosening the amount match', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        purchase_units: [{ reference_id: 'purchase-1', amount: { currency_code: 'USD', value: 9.99 } }],
        links: [{ rel: 'approve', href: 'https://sandbox.paypal.com/approve' }],
      }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'sandbox', PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'client', PAYPAL_CLIENT_SECRET: 'secret',
    }), asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    expect(checkout.providerReference).toBe('ORDER-1');
  });

  it('still rejects when neither reference_id nor custom_id matches the purchase', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        purchase_units: [{ reference_id: 'default', amount: { currency_code: 'USD', value: '9.99' } }],
        links: [{ rel: 'approve', href: 'https://sandbox.paypal.com/approve' }],
      }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'sandbox', PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'client', PAYPAL_CLIENT_SECRET: 'secret',
    }), asFetch(fetchMock));
    await expect(provider.createCheckout(checkoutInput)).rejects.toThrow(/does not match the requested purchase \(units=1/);
  });

  it('rejects a numeric amount that differs from the purchase', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        purchase_units: [{ reference_id: 'purchase-1', amount: { currency_code: 'USD', value: 1 } }],
        links: [{ rel: 'approve', href: 'https://sandbox.paypal.com/approve' }],
      }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'sandbox', PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'client', PAYPAL_CLIENT_SECRET: 'secret',
    }), asFetch(fetchMock));
    await expect(provider.createCheckout(checkoutInput)).rejects.toThrow('does not match the requested purchase');
  });

  it('rejects a PayPal order response with a different amount', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'ORDER-1',
        purchase_units: [{ reference_id: 'purchase-1', amount: { currency_code: 'USD', value: '1.00' } }],
        links: [{ rel: 'approve', href: 'https://sandbox.paypal.com/approve' }],
      }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'sandbox', PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'client', PAYPAL_CLIENT_SECRET: 'secret',
    }), asFetch(fetchMock));
    await expect(provider.createCheckout(checkoutInput)).rejects.toThrow('does not match the requested purchase');
  });

  it('uses separate live credentials and production endpoints only after explicit opt-in', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'live-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'LIVE-ORDER-1',
        purchase_units: [{ reference_id: 'purchase-1', custom_id: 'purchase-1', amount: { currency_code: 'USD', value: '9.99' } }],
        links: [{ rel: 'approve', href: 'https://www.paypal.com/approve' }],
      }));
    const config = getPayPalConfig({
      PAYPAL_MODE: 'live',
      PAYPAL_TRANSPORT: 'rest',
      ALLOW_LIVE_PAYMENTS: 'true',
      PAYPAL_LIVE_CLIENT_ID: 'live-client',
      PAYPAL_LIVE_CLIENT_SECRET: 'live-secret',
      PAYPAL_SANDBOX_CLIENT_ID: 'sandbox-client',
      PAYPAL_SANDBOX_CLIENT_SECRET: 'sandbox-secret',
    });
    const provider = new PayPalRestProvider(config, asFetch(fetchMock));
    const checkout = await provider.createCheckout(checkoutInput);
    expect(checkout.checkoutUrl).toBe('https://www.paypal.com/approve');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api-m.paypal.com/v1/oauth2/token');
    expect(fetchMock.mock.calls[1][0]).toBe('https://api-m.paypal.com/v2/checkout/orders');
    const auth = fetchMock.mock.calls[0][1] as RequestInit;
    expect(auth.headers).toMatchObject({ Authorization: `Basic ${Buffer.from('live-client:live-secret').toString('base64')}` });
  });

  it('does not fall back to generic or sandbox credentials when live credentials are missing', () => {
    expect(() => getPaymentProvider({
      NODE_ENV: 'production',
      PAYMENT_PROVIDER: 'paypal',
      PAYPAL_MODE: 'live',
      PAYPAL_TRANSPORT: 'rest',
      ALLOW_LIVE_PAYMENTS: 'true',
      PAYPAL_CLIENT_ID: 'sandbox-client',
      PAYPAL_CLIENT_SECRET: 'sandbox-secret',
      PAYPAL_SANDBOX_CLIENT_ID: 'sandbox-client',
      PAYPAL_SANDBOX_CLIENT_SECRET: 'sandbox-secret',
    })).toThrow('Live PayPal is not fully configured');
    expect(() => getPaymentProvider({
      NODE_ENV: 'production',
      PAYMENT_PROVIDER: 'paypal',
      PAYPAL_MODE: 'live',
      PAYPAL_TRANSPORT: 'rest',
      ALLOW_LIVE_PAYMENTS: 'true',
      PAYPAL_CLIENT_ID: 'generic-client',
      PAYPAL_CLIENT_SECRET: 'generic-secret',
    })).toThrow('Live PayPal is not fully configured');
  });

  it('verifies PayPal webhooks through the native verification endpoint', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({ verification_status: 'SUCCESS' }));
    const provider = new PayPalRestProvider(getPayPalConfig({
      PAYPAL_MODE: 'sandbox',
      PAYPAL_TRANSPORT: 'rest',
      PAYPAL_CLIENT_ID: 'client',
      PAYPAL_CLIENT_SECRET: 'secret',
      PAYPAL_WEBHOOK_ID: 'webhook-id',
    }), asFetch(fetchMock));
    const headers = new Headers({
      'paypal-auth-algo': 'SHA256withRSA',
      'paypal-cert-url': 'https://api.paypal.com/cert.pem',
      'paypal-transmission-id': 'transmission',
      'paypal-transmission-sig': 'signature',
      'paypal-transmission-time': '2026-12-28T00:00:00Z',
    });
    await expect(provider.verifyWebhook({ id: 'event-1' }, headers)).resolves.toBe(true);
    expect(fetchMock.mock.calls[1][0]).toBe('https://api-m.sandbox.paypal.com/v1/notifications/verify-webhook-signature');
    const body = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string) as { webhook_id: string };
    expect(body.webhook_id).toBe('webhook-id');
  });
});

describe('email provider framework', () => {
  it('uses an in-memory mock by default', async () => {
    const fetchMock = vi.fn();
    const provider = getEmailProvider({}, asFetch(fetchMock));
    expect(provider).toBeInstanceOf(MockEmailProvider);
    const result = await provider.send({ to: ['user@example.com'], subject: 'Test', text: 'Test' });
    expect(result.id).toMatch(/^mock_/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not send through Resend unless explicitly enabled', async () => {
    const fetchMock = vi.fn();
    const config = getEmailConfig({
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 'test-key',
      EMAIL_FROM: 'ApplyKit <test@example.com>',
      ALLOW_EMAIL_SEND: 'false',
    });
    const provider = new ResendEmailProvider(config, asFetch(fetchMock));
    await expect(provider.send({ to: ['user@example.com'], subject: 'Test', text: 'Test' }))
      .rejects.toThrow('Real email sending is not enabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not send when opted in but Resend configuration is missing', async () => {
    const fetchMock = vi.fn();
    const provider = getEmailProvider({
      EMAIL_PROVIDER: 'resend',
      ALLOW_EMAIL_SEND: 'true',
    }, asFetch(fetchMock));
    await expect(provider.send({ to: ['user@example.com'], subject: 'Test', text: 'Test' }))
      .rejects.toThrow('Resend is not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the Resend emails endpoint only after explicit opt-in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'email_1' }));
    const config = getEmailConfig({
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 'test-key',
      EMAIL_FROM: 'ApplyKit <test@example.com>',
      ALLOW_EMAIL_SEND: 'true',
    });
    const provider = new ResendEmailProvider(config, asFetch(fetchMock));
    const result = await provider.send({ to: ['user@example.com'], subject: 'Test', html: '<p>Test</p>' });
    expect(result).toEqual({ id: 'email_1' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(init.body as string)).toMatchObject({
      from: 'ApplyKit <test@example.com>',
      to: ['user@example.com'],
      subject: 'Test',
      html: '<p>Test</p>',
    });
  });
});
