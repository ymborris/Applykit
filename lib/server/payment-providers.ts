import { createHash } from 'node:crypto';
import { ApiError } from '@/lib/api-error';

export type PaymentProviderName = 'sandbox' | 'paypal';
export type PaymentMode = 'sandbox' | 'live';
export type PaymentTransport = 'mock' | 'rest';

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
  mode: PaymentMode;
};

export type CaptureResult = {
  providerReference: string;
  status: 'paid' | 'pending' | 'failed' | 'refunded';
  providerStatus: string;
  captureId: string | null;
  payerId: string | null;
  amount: { value: string; currency: string } | null;
};

export type ProviderActionResult = {
  providerReference: string;
  status: 'cancelled' | 'refunded' | 'pending' | 'failed';
  providerStatus: string;
  captureId?: string;
};

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  readonly mode: PaymentMode;
  readonly transport: PaymentTransport;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  captureCheckout(input: { providerReference: string }): Promise<CaptureResult>;
  cancelCheckout(input: { providerReference: string }): Promise<ProviderActionResult>;
  refundCheckout(input: { captureId: string }): Promise<ProviderActionResult>;
  getCheckoutStatus?(input: { providerReference: string }): Promise<{ providerReference: string; status: string }>;
  verifyWebhook?(event: Record<string, unknown>, headers: Headers): Promise<boolean>;
}

function required(value: string | undefined, field: string) {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) throw new ApiError(`${field} is required.`, 400);
  return trimmed;
}

function normalizeAmount(value: string) {
  const amount = required(value, 'amount');
  const numeric = Number(amount);
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isFinite(numeric) || numeric <= 0 || numeric > 99999999.99) {
    throw new ApiError('PayPal requires a positive amount with at most two decimal places.', 400);
  }
  return amount;
}

function normalizeCurrency(value: string) {
  const currency = required(value, 'currency').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new ApiError('Currency must be a three-letter code.', 400);
  return currency;
}

function validateUrl(value: string, field: string, mode: PaymentMode) {
  const url = required(value, field);
  try {
    const parsed = new URL(url);
    const localHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(mode === 'sandbox' && localHttp)) {
      throw new Error('unsupported protocol');
    }
  } catch {
    throw new ApiError(`${field} must be a valid ${mode === 'live' ? 'HTTPS' : 'HTTP or HTTPS'} URL.`, 400);
  }
  return url;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function stringField(value: Record<string, unknown> | null, key: string) {
  const field = value?.[key];
  return typeof field === 'string' && field.trim() ? field.trim() : null;
}

/**
 * PayPal documents money values as strings, but some live integrations return
 * them as JSON numbers. Accept either shape; the value comparison below stays
 * an exact 2-decimal match, so this never loosens the amount check.
 */
function moneyField(value: Record<string, unknown> | null, key: string) {
  const field = value?.[key];
  if (typeof field === 'number' && Number.isFinite(field)) return String(field);
  return typeof field === 'string' && field.trim() ? field.trim() : null;
}

function mockReference(prefix: string, reference: string) {
  return `${prefix}_${createHash('sha256').update(reference).digest('hex').slice(0, 32)}`;
}

/** A deterministic test double. It never makes a network request or moves money. */
export class MockPaymentProvider implements PaymentProvider {
  readonly transport = 'mock' as const;

  constructor(readonly name: PaymentProviderName = 'sandbox', readonly mode: PaymentMode = 'sandbox') {
    if (mode === 'live') throw new ApiError('Mock payments cannot be used in live mode.', 503);
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    const reference = required(input.reference, 'reference');
    required(input.idempotencyKey, 'idempotencyKey');
    const prefix = this.name === 'paypal' ? 'paypal_sandbox' : 'sandbox';
    return {
      provider: this.name,
      providerReference: mockReference(prefix, reference),
      checkoutUrl: null,
      status: 'created',
      mode: this.mode,
    };
  }

  async captureCheckout(input: { providerReference: string }): Promise<CaptureResult> {
    const providerReference = required(input.providerReference, 'providerReference');
    return {
      providerReference,
      status: 'paid',
      providerStatus: 'COMPLETED',
      captureId: mockReference('mock_capture', providerReference),
      payerId: null,
      amount: null,
    };
  }

  async getCheckoutStatus(input: { providerReference: string }): Promise<{ providerReference: string; status: string }> {
    return { providerReference: required(input.providerReference, 'providerReference'), status: 'CREATED' };
  }

  async cancelCheckout(input: { providerReference: string }): Promise<ProviderActionResult> {
    const providerReference = required(input.providerReference, 'providerReference');
    return { providerReference, status: 'cancelled', providerStatus: 'CANCELLED' };
  }

  async refundCheckout(input: { captureId: string }): Promise<ProviderActionResult> {
    const captureId = required(input.captureId, 'captureId');
    return { providerReference: captureId, captureId, status: 'refunded', providerStatus: 'COMPLETED' };
  }
}

export type PayPalConfig = {
  mode: PaymentMode;
  transport: PaymentTransport;
  clientId: string | null;
  clientSecret: string | null;
  webhookId: string | null;
  allowLive: boolean;
};

/**
 * Select mode-specific credentials first. Both sandbox and live values can
 * coexist in Netlify; generic credentials are only a sandbox migration fallback.
 */
export function getPayPalConfig(env: Record<string, string | undefined> = process.env): PayPalConfig {
  const mode = (env.PAYPAL_MODE || 'sandbox').trim();
  if (mode !== 'sandbox' && mode !== 'live') throw new ApiError('PAYPAL_MODE must be sandbox or live.', 400);
  const transport = (env.PAYPAL_TRANSPORT || 'mock').trim();
  if (transport !== 'mock' && transport !== 'rest') throw new ApiError('PAYPAL_TRANSPORT must be mock or rest.', 400);
  const allowLive = env.ALLOW_LIVE_PAYMENTS === 'true';
  if (mode === 'live' && !allowLive) throw new ApiError('Live PayPal is not enabled. Set ALLOW_LIVE_PAYMENTS=true only after production approval.', 503);
  if (mode === 'live' && transport !== 'rest') throw new ApiError('Live PayPal requires PAYPAL_TRANSPORT=rest.', 503);

  const prefix = mode === 'live' ? 'PAYPAL_LIVE_' : 'PAYPAL_SANDBOX_';
  // Generic credentials are a sandbox migration fallback only. Never send
  // sandbox credentials to the production PayPal endpoint accidentally.
  const genericFallback = mode === 'sandbox';
  return {
    mode,
    transport,
    clientId: env[`${prefix}CLIENT_ID`]?.trim() || (genericFallback ? env.PAYPAL_CLIENT_ID?.trim() : null) || null,
    clientSecret: env[`${prefix}CLIENT_SECRET`]?.trim() || (genericFallback ? env.PAYPAL_CLIENT_SECRET?.trim() : null) || null,
    webhookId: env[`${prefix}WEBHOOK_ID`]?.trim() || (genericFallback ? env.PAYPAL_WEBHOOK_ID?.trim() : null) || null,
    allowLive,
  };
}

/** PayPal Orders API adapter with hard-coded sandbox and production endpoints. */
export class PayPalRestProvider implements PaymentProvider {
  readonly name = 'paypal' as const;
  readonly transport = 'rest' as const;
  private accessToken: string | null = null;
  private accessTokenExpiresAt = 0;

  constructor(readonly config: PayPalConfig, private readonly fetchImpl: typeof fetch = fetch) {
    if (config.transport !== 'rest') throw new ApiError('PayPal REST requires the rest transport.', 503);
    if (config.mode === 'live' && (!config.allowLive || !config.clientId || !config.clientSecret)) {
      throw new ApiError('Live PayPal is not fully configured.', 503);
    }
    if (!config.clientId || !config.clientSecret) {
      throw new ApiError(`PayPal ${config.mode} credentials are not configured.`, 503);
    }
  }

  get mode() { return this.config.mode; }
  private get baseUrl() { return this.config.mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'; }

  private async readJson(response: Response, message: string): Promise<Record<string, unknown>> {
    try {
      const data: unknown = await response.json();
      const parsed = record(data);
      if (!parsed) throw new Error('not an object');
      return parsed;
    } catch {
      throw new ApiError(message, 502);
    }
  }

  private async getAccessToken() {
    if (this.accessToken && this.accessTokenExpiresAt > Date.now()) return this.accessToken;
    if (!this.config.clientId || !this.config.clientSecret) {
      throw new ApiError(`PayPal ${this.config.mode} credentials are not configured.`, 503);
    }
    const basic = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64');
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      });
    } catch {
      throw new ApiError('PayPal authentication could not be reached.', 502);
    }
    if (!response.ok) throw await this.requestFailed(response, 'authentication');
    const data = await this.readJson(response, 'PayPal returned an invalid authentication response.');
    const accessToken = stringField(data, 'access_token');
    if (!accessToken) throw new ApiError('PayPal returned an invalid authentication response.', 502);
    const expiresValue = data.expires_in;
    const expiresIn = typeof expiresValue === 'number' && Number.isFinite(expiresValue) && expiresValue > 0 ? expiresValue : 300;
    this.accessToken = accessToken;
    this.accessTokenExpiresAt = Date.now() + Math.max(1, expiresIn - 60) * 1000;
    return accessToken;
  }

  private async request(path: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Authorization', `Bearer ${await this.getAccessToken()}`);
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new ApiError('PayPal could not be reached.', 502);
    }
    if (!response.ok) throw await this.requestFailed(response);
    return response;
  }

  /**
   * Turns a non-ok PayPal HTTP response into an actionable error: the HTTP
   * status plus PayPal's error name, message, and debug_id (the identifier
   * PayPal support asks for). Nothing secret is exposed - these fields are
   * PayPal's own diagnostic payload.
   */
  private async requestFailed(response: Response, label = 'request'): Promise<ApiError> {
    let detail = '';
    let debugId = '';
    try {
      const body = await response.text();
      let parsed: Record<string, unknown> | null = null;
      try { parsed = JSON.parse(body) as Record<string, unknown>; } catch { parsed = null; }
      if (parsed) {
        const name = stringField(parsed, 'name') ?? '';
        const message = stringField(parsed, 'message') ?? '';
        debugId = stringField(parsed, 'debug_id') ?? '';
        const issues = Array.isArray(parsed.details)
          ? parsed.details.map(record)
            .map((entry) => stringField(entry, 'issue') || stringField(entry, 'description'))
            .filter(Boolean)
            .slice(0, 2)
          : [];
        detail = [name, message || issues.join(', ')].filter(Boolean).join(': ');
        if (!detail && issues.length) detail = issues.join(', ');
      } else if (body) {
        detail = body;
      }
    } catch {
      // body unreadable - fall through with the status alone
    }
    detail = detail.replace(/\s+/g, ' ').trim().slice(0, 240);
    debugId = debugId.trim();
    console.error('[paypal] request failed', JSON.stringify({ mode: this.config.mode, status: response.status, detail, debugId }));
    const parts = [`HTTP ${response.status}`, detail, debugId ? `debug_id=${debugId}` : ''].filter(Boolean);
    return new ApiError(`PayPal ${this.config.mode} ${label} failed (${parts.join('; ')}).`, 502);
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    const amount = normalizeAmount(input.amount);
    const currency = normalizeCurrency(input.currency);
    const reference = required(input.reference, 'reference');
    const idempotencyKey = required(input.idempotencyKey, 'idempotencyKey');
    if (idempotencyKey.length > 100) throw new ApiError('Idempotency key is too long.', 400);
    const returnUrl = validateUrl(input.returnUrl, 'returnUrl', this.mode);
    const cancelUrl = validateUrl(input.cancelUrl, 'cancelUrl', this.mode);

    const response = await this.request('/v2/checkout/orders', {
      method: 'POST',
      // representation=full asks PayPal to echo the created order including
      // its purchase_units; some live accounts answer minimally regardless,
      // which the GET-based fallback below handles authoritatively.
      headers: { 'Content-Type': 'application/json', 'Prefer': 'representation=full', 'PayPal-Request-Id': idempotencyKey },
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
    let data = await this.readJson(response, 'PayPal returned an invalid order.');
    const orderId = stringField(data, 'id');
    if (!orderId) throw new ApiError('PayPal returned an invalid order.', 502);
    let units = Array.isArray(data.purchase_units)
      ? data.purchase_units.map(record).filter((unit): unit is Record<string, unknown> => Boolean(unit))
      : [];
    let echoAvailable = units.length > 0;
    if (!echoAvailable) {
      // Some live accounts return a minimal create representation
      // (id, status, links — no purchase_units echo). Re-read the order
      // authoritatively and verify against that full representation. If the
      // re-read itself fails or still shows no units, DO NOT block checkout:
      // the amount was set server-side from the database, and the money gate
      // lives at capture time (assertCaptureAmount on the return path plus
      // the amount/currency check in the signed-webhook grant path).
      try {
        const fetched = await this.request(`/v2/checkout/orders/${encodeURIComponent(orderId)}`, { method: 'GET' });
        const full = await this.readJson(fetched, 'PayPal returned an invalid order.');
        units = Array.isArray(full.purchase_units)
          ? full.purchase_units.map(record).filter((unit): unit is Record<string, unknown> => Boolean(unit))
          : [];
        echoAvailable = units.length > 0;
        if (echoAvailable) {
          const createLinks = Array.isArray(data.links) ? (data.links as unknown[]) : [];
          const fullLinks = Array.isArray(full.links) ? (full.links as unknown[]) : [];
          data = { ...full, links: createLinks.length ? createLinks : fullLinks };
        }
      } catch (reReadError) {
        console.error('[paypal] create order re-read failed', JSON.stringify({
          mode: this.config.mode,
          orderId,
          error: reReadError instanceof Error ? reReadError.message : String(reReadError),
        }));
      }
    }
    const unit = units.length === 1 ? units[0] : null;
    const returnedAmount = record(unit?.amount ?? null);
    const returnedValue = moneyField(returnedAmount, 'value');
    const returnedCurrency = stringField(returnedAmount, 'currency_code');
    // PayPal echoes custom_id reliably, while some live integrations normalize
    // reference_id to "default", so either field matching the purchase
    // reference is accepted. The amount and currency must still equal the
    // server-side purchase exactly — this check never loosens the money match.
    const referenceMatches = Boolean(unit)
      && (stringField(unit, 'reference_id') === reference || stringField(unit, 'custom_id') === reference);
    if (echoAvailable && (!unit || !referenceMatches
      || !returnedValue || Number(returnedValue).toFixed(2) !== Number(amount).toFixed(2)
      || returnedCurrency?.toUpperCase() !== currency)) {
      const diagnostic = {
        mode: this.config.mode,
        units: units.length,
        referenceId: unit ? stringField(unit, 'reference_id') : null,
        customId: unit ? stringField(unit, 'custom_id') : null,
        amount: returnedValue,
        currency: returnedCurrency,
        status: stringField(data, 'status'),
      };
      console.error('[paypal] create order echo mismatch', JSON.stringify(diagnostic));
      throw new ApiError(
        'PayPal returned an order that does not match the requested purchase '
        + `(units=${diagnostic.units}, reference_id=${JSON.stringify(diagnostic.referenceId)}, `
        + `custom_id=${JSON.stringify(diagnostic.customId)}, amount=${JSON.stringify(diagnostic.amount)}, `
        + `currency=${JSON.stringify(diagnostic.currency)}, status=${JSON.stringify(diagnostic.status)}, `
        + `mode=${diagnostic.mode}).`,
        502,
      );
    }
    if (!echoAvailable) {
      console.error('[paypal] create echo unavailable - proceeding on capture-time verification', JSON.stringify({
        mode: this.config.mode,
        orderId,
        status: stringField(data, 'status'),
      }));
    }
    const links = Array.isArray(data.links) ? data.links : [];
    const approval = links.map(record).find((link) => {
      const rel = stringField(link, 'rel');
      const href = stringField(link, 'href');
      if (!href || (rel !== 'approve' && rel !== 'payer-action')) return false;
      try {
        const url = new URL(href);
        const paypalHost = url.hostname === 'paypal.com' || url.hostname.endsWith('.paypal.com');
        const sandboxHost = url.hostname === 'sandbox.paypal.com' || url.hostname.endsWith('.sandbox.paypal.com');
        return url.protocol === 'https:' && paypalHost && (this.mode === 'live' ? !sandboxHost : sandboxHost);
      } catch {
        return false;
      }
    });
    const checkoutUrl = approval ? stringField(approval, 'href') : null;
    if (!checkoutUrl) throw new ApiError('PayPal did not return a valid approval link.', 502);
    return { provider: 'paypal', providerReference: orderId, checkoutUrl, status: 'created', mode: this.mode };
  }

  async captureCheckout(input: { providerReference: string }): Promise<CaptureResult> {
    const providerReference = required(input.providerReference, 'providerReference');
    const response = await this.request(`/v2/checkout/orders/${encodeURIComponent(providerReference)}/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const data = await this.readJson(response, 'PayPal returned an invalid capture response.');
    const providerStatus = stringField(data, 'status') || 'UNKNOWN';
    const units = Array.isArray(data.purchase_units) ? data.purchase_units.map(record).filter((unit): unit is Record<string, unknown> => Boolean(unit)) : [];
    const payments = units.map((unit) => record(unit.payments)).filter((payment): payment is Record<string, unknown> => Boolean(payment));
    const captures = payments.flatMap((payment) => Array.isArray(payment.captures) ? payment.captures.map(record) : []).filter((capture): capture is Record<string, unknown> => Boolean(capture));
    const capture = captures[0] ?? null;
    const firstUnit = units[0] ?? null;
    const amountRecord = record(capture?.amount) ?? record(firstUnit?.amount);
    const amountValue = stringField(amountRecord, 'value');
    const amountCurrency = stringField(amountRecord, 'currency_code');
    const payer = record(data.payer);
    const status = providerStatus === 'COMPLETED' ? 'paid' : ['FAILED', 'DECLINED'].includes(providerStatus) ? 'failed' : 'pending';
    return {
      providerReference,
      status,
      providerStatus,
      captureId: stringField(capture, 'id'),
      payerId: stringField(payer, 'payer_id'),
      amount: amountValue && amountCurrency ? { value: amountValue, currency: amountCurrency } : null,
    };
  }

  async getCheckoutStatus(input: { providerReference: string }): Promise<{ providerReference: string; status: string }> {
    const providerReference = required(input.providerReference, 'providerReference');
    const response = await this.request(`/v2/checkout/orders/${encodeURIComponent(providerReference)}`, { method: 'GET' });
    const data = await this.readJson(response, 'PayPal returned an invalid order status.');
    return { providerReference, status: stringField(data, 'status') || 'UNKNOWN' };
  }

  async cancelCheckout(input: { providerReference: string }): Promise<ProviderActionResult> {
    required(input.providerReference, 'providerReference');
    throw new ApiError('PayPal Orders API does not provide a general cancel-order operation. Close the pending ApplyKit purchase locally instead.', 409);
  }

  async refundCheckout(input: { captureId: string }): Promise<ProviderActionResult> {
    const captureId = required(input.captureId, 'captureId');
    const response = await this.request(`/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'PayPal-Request-Id': `refund:${captureId}` },
      body: '{}',
    });
    const data = await this.readJson(response, 'PayPal returned an invalid refund response.');
    const providerStatus = stringField(data, 'status') || 'UNKNOWN';
    const status = providerStatus === 'COMPLETED' ? 'refunded' : providerStatus === 'PENDING' ? 'pending' : 'failed';
    return { providerReference: captureId, captureId, status, providerStatus };
  }

  async verifyWebhook(event: Record<string, unknown>, headers: Headers): Promise<boolean> {
    if (!this.config.webhookId) throw new ApiError('PayPal webhook verification is not configured.', 503);
    const header = (name: string) => headers.get(name)?.trim() || '';
    const authAlgo = header('paypal-auth-algo');
    const certUrl = header('paypal-cert-url');
    const transmissionId = header('paypal-transmission-id');
    const transmissionSig = header('paypal-transmission-sig');
    const transmissionTime = header('paypal-transmission-time');
    if (!authAlgo || !certUrl || !transmissionId || !transmissionSig || !transmissionTime) {
      throw new ApiError('PayPal webhook headers are missing.', 401);
    }
    const response = await this.request('/v1/notifications/verify-webhook-signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: this.config.webhookId,
        webhook_event: event,
      }),
    });
    const data = await this.readJson(response, 'PayPal could not verify the webhook.');
    if (data.verification_status !== 'SUCCESS') throw new ApiError('Invalid PayPal webhook signature.', 401);
    return true;
  }
}

export type PaymentRuntime = {
  provider: PaymentProvider;
  mode: PaymentMode;
  recordProvider: string;
  transport: PaymentTransport;
};

/** Resolve one coherent provider/mode pair and keep sandbox and live records separate. */
export function getPaymentRuntime(env: Record<string, string | undefined> = process.env): PaymentRuntime {
  const name = (env.PAYMENT_PROVIDER || 'sandbox').trim();
  const requestedMode = (env.PAYMENT_MODE || '').trim();
  const paypalMode = (env.PAYPAL_MODE || '').trim();
  const mode = requestedMode || (name === 'paypal' ? paypalMode || 'sandbox' : 'sandbox');
  if (mode !== 'sandbox' && mode !== 'live') throw new ApiError('PAYMENT_MODE must be sandbox or live.', 400);
  if (name === 'sandbox') {
    if (mode !== 'sandbox') throw new ApiError('Live payments require PAYMENT_PROVIDER=paypal.', 503);
    return { provider: new MockPaymentProvider('sandbox', 'sandbox'), mode: 'sandbox', recordProvider: 'sandbox', transport: 'mock' };
  }
  if (name !== 'paypal') throw new ApiError('Unsupported payment provider.', 400);
  if (paypalMode && paypalMode !== mode) throw new ApiError('PAYMENT_MODE and PAYPAL_MODE must match.', 400);
  const config = getPayPalConfig({ ...env, PAYPAL_MODE: mode });
  if (mode === 'live' && env.NODE_ENV !== 'production') {
    throw new ApiError('Live PayPal requires a production deployment.', 503);
  }
  const provider = config.transport === 'rest'
    ? new PayPalRestProvider(config)
    : new MockPaymentProvider('paypal', config.mode);
  return { provider, mode, recordProvider: `paypal:${mode}`, transport: config.transport };
}

export function getPaymentProvider(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): PaymentProvider {
  const runtime = getPaymentRuntime(env);
  if (runtime.provider instanceof PayPalRestProvider && fetchImpl !== fetch) {
    return new PayPalRestProvider(runtime.provider.config, fetchImpl);
  }
  return runtime.provider;
}
