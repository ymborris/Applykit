import { randomUUID } from 'node:crypto';
import { ApiError } from '@/lib/api-error';

export type PaymentProviderName = 'sandbox' | 'paypal';

export type CheckoutInput = {
  amount: string;
  currency: string;
  reference: string;
  idempotencyKey: string;
  returnUrl: string;
  cancelUrl: string;
};

export type CheckoutResult = {
  provider: PaymentProviderName;
  providerReference: string;
  checkoutUrl: string | null;
  status: 'created';
};

export type CaptureResult = {
  providerReference: string;
  status: 'paid' | 'pending' | 'failed';
  providerStatus: string;
};

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  captureCheckout(input: { providerReference: string }): Promise<CaptureResult>;
}

type FetchImplementation = typeof fetch;

const PAYPAL_SANDBOX_BASE_URL = 'https://api-m.sandbox.paypal.com';

function required(value: string | undefined, field: string) {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) throw new ApiError(`${field} is required.`, 400);
  return trimmed;
}

function normalizeAmount(value: string) {
  const amount = required(value, 'amount');
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
    throw new ApiError('PayPal requires a positive amount with at most two decimal places.', 400);
  }
  return amount;
}

function normalizeCurrency(value: string) {
  const currency = required(value, 'currency').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new ApiError('Currency must be a three-letter code.', 400);
  return currency;
}

function validateUrl(value: string, field: string) {
  const url = required(value, field);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('unsupported protocol');
  } catch {
    throw new ApiError(`${field} must be a valid HTTP or HTTPS URL.`, 400);
  }
  return url;
}

/** A test double. It never makes a network request or moves money. */
export class MockPaymentProvider implements PaymentProvider {
  constructor(readonly name: PaymentProviderName = 'sandbox') {}

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    required(input.reference, 'reference');
    const prefix = this.name === 'paypal' ? 'paypal_sandbox_' : 'sandbox_';
    return {
      provider: this.name,
      providerReference: `${prefix}${randomUUID()}`,
      checkoutUrl: null,
      status: 'created',
    };
  }

  async captureCheckout(input: { providerReference: string }): Promise<CaptureResult> {
    const providerReference = required(input.providerReference, 'providerReference');
    return { providerReference, status: 'paid', providerStatus: 'COMPLETED' };
  }
}

export type PayPalConfig = {
  mode: 'sandbox';
  transport: 'mock' | 'rest';
  clientId: string | null;
  clientSecret: string | null;
  webhookId: string | null;
};

/** Live PayPal is deliberately rejected; this adapter can only use sandbox mode. */
export function getPayPalConfig(env: Record<string, string | undefined> = process.env): PayPalConfig {
  const mode = (env.PAYPAL_MODE || 'sandbox').trim();
  if (mode !== 'sandbox') {
    throw new ApiError('Live PayPal is not enabled in this build.', 503);
  }
  const transport = (env.PAYPAL_TRANSPORT || 'mock').trim();
  if (transport !== 'mock' && transport !== 'rest') {
    throw new ApiError('PAYPAL_TRANSPORT must be mock or rest.', 400);
  }
  return {
    mode: 'sandbox',
    transport,
    clientId: env.PAYPAL_CLIENT_ID?.trim() || null,
    clientSecret: env.PAYPAL_CLIENT_SECRET?.trim() || null,
    webhookId: env.PAYPAL_WEBHOOK_ID?.trim() || null,
  };
}

/** PayPal Orders API adapter. It has a hard-coded sandbox base URL and no live fallback. */
export class PayPalRestProvider implements PaymentProvider {
  readonly name = 'paypal' as const;
  private accessToken: string | null = null;
  private accessTokenExpiresAt = 0;

  constructor(
    private readonly config: PayPalConfig,
    private readonly fetchImpl: FetchImplementation = fetch,
  ) {
    if (config.mode !== 'sandbox' || config.transport !== 'rest') {
      throw new ApiError('PayPal REST requires sandbox mode and the rest transport.', 503);
    }
    if (!config.clientId || !config.clientSecret) {
      throw new ApiError('PayPal sandbox credentials are not configured.', 503);
    }
  }

  private async getAccessToken() {
    if (this.accessToken && this.accessTokenExpiresAt > Date.now()) return this.accessToken;
    if (!this.config.clientId || !this.config.clientSecret) {
      throw new ApiError('PayPal sandbox credentials are not configured.', 503);
    }
    const basic = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64');
    const response = await this.fetchImpl(`${PAYPAL_SANDBOX_BASE_URL}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!response.ok) throw new ApiError('PayPal sandbox authentication failed.', 502);
    const data = await response.json() as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== 'string' || !data.access_token) {
      throw new ApiError('PayPal returned an invalid authentication response.', 502);
    }
    this.accessToken = data.access_token;
    const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 300;
    this.accessTokenExpiresAt = Date.now() + Math.max(1, expiresIn - 60) * 1000;
    return this.accessToken;
  }

  private async request(path: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Authorization', `Bearer ${await this.getAccessToken()}`);
    const response = await this.fetchImpl(`${PAYPAL_SANDBOX_BASE_URL}${path}`, { ...init, headers });
    if (!response.ok) throw new ApiError('PayPal sandbox request failed.', 502);
    return response;
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    const amount = normalizeAmount(input.amount);
    const currency = normalizeCurrency(input.currency);
    const reference = required(input.reference, 'reference');
    const idempotencyKey = required(input.idempotencyKey, 'idempotencyKey');
    if (idempotencyKey.length > 100) throw new ApiError('Idempotency key is too long.', 400);
    const returnUrl = validateUrl(input.returnUrl, 'returnUrl');
    const cancelUrl = validateUrl(input.cancelUrl, 'cancelUrl');

    const response = await this.request('/v2/checkout/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'PayPal-Request-Id': idempotencyKey,
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: reference,
          custom_id: reference,
          amount: { currency_code: currency, value: amount },
        }],
        application_context: {
          brand_name: 'ApplyKit',
          return_url: returnUrl,
          cancel_url: cancelUrl,
        },
      }),
    });
    const data = await response.json() as { id?: unknown; links?: unknown };
    if (typeof data.id !== 'string' || !data.id) {
      throw new ApiError('PayPal returned an invalid order.', 502);
    }
    const links = Array.isArray(data.links) ? data.links : [];
    const approval = links.find((link: unknown) => {
      if (!link || typeof link !== 'object') return false;
      const candidate = link as { rel?: unknown; href?: unknown };
      return (candidate.rel === 'approve' || candidate.rel === 'payer-action') && typeof candidate.href === 'string';
    }) as { href?: string } | undefined;
    return {
      provider: 'paypal',
      providerReference: data.id,
      checkoutUrl: approval?.href ?? null,
      status: 'created',
    };
  }

  async captureCheckout(input: { providerReference: string }): Promise<CaptureResult> {
    const providerReference = required(input.providerReference, 'providerReference');
    const response = await this.request(`/v2/checkout/orders/${encodeURIComponent(providerReference)}/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const data = await response.json() as { status?: unknown };
    if (typeof data.status !== 'string' || !data.status) {
      throw new ApiError('PayPal returned an invalid capture response.', 502);
    }
    const status = data.status === 'COMPLETED' ? 'paid' : data.status === 'FAILED' ? 'failed' : 'pending';
    return { providerReference, status, providerStatus: data.status };
  }
}

/** Select a provider without ever selecting a live PayPal endpoint. */
export function getPaymentProvider(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchImplementation = fetch,
): PaymentProvider {
  const name = (env.PAYMENT_PROVIDER || 'sandbox').trim();
  if (name === 'sandbox') return new MockPaymentProvider('sandbox');
  if (name === 'paypal') {
    const config = getPayPalConfig(env);
    return config.transport === 'rest'
      ? new PayPalRestProvider(config, fetchImpl)
      : new MockPaymentProvider('paypal');
  }
  throw new ApiError('Unsupported payment provider.', 400);
}
