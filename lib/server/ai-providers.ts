import { buildAiPrompt, cleanAiSuggestion, type AiRequest } from '@/lib/ai-policy';

export type AiProviderName = 'openai' | 'gemini' | 'grok';
export type AiEventProvider = AiProviderName | 'system';
export type AiProviderEvent = {
  provider: AiEventProvider;
  eventType: 'quota' | 'error' | 'fallback' | 'unavailable';
  message: string;
  metadata?: Record<string, string | number | boolean>;
};

export type AiUsage = {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** Null when the provider did not return a usable monetary cost. */
  costUsd?: number | null;
};

export type AiProviderResult = {
  text: string;
  provider: AiProviderName;
  fallback: boolean;
  usage?: AiUsage;
};

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

class ProviderFailure extends Error {
  kind: 'quota' | 'error';
  status?: number;

  constructor(message: string, kind: 'quota' | 'error' = 'error', status?: number) {
    super(message);
    this.name = 'ProviderFailure';
    this.kind = kind;
    this.status = status;
  }
}

type Environment = Record<string, string | undefined>;
type FetchImplementation = typeof fetch;

type ProviderConfig = {
  key: string;
};

const providerKeyVariables: Record<AiProviderName, string> = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  grok: 'GROK_API_KEY',
};

const defaultOrder: AiProviderName[] = ['openai', 'gemini', 'grok'];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function providerOrder(env: Environment): AiProviderName[] {
  const selected = env.AI_PROVIDER?.trim();
  if (selected && selected !== 'auto') {
    return defaultOrder.includes(selected as AiProviderName) ? [selected as AiProviderName] : [];
  }
  const requested = env.AI_PROVIDER_ORDER?.split(',').map((value) => value.trim()).filter((value): value is AiProviderName => defaultOrder.includes(value as AiProviderName)) ?? [];
  return requested.length ? requested : defaultOrder;
}

function providerConfig(provider: AiProviderName, env: Environment): ProviderConfig | null {
  const key = env[providerKeyVariables[provider]]?.trim();
  return key ? { key } : null;
}

function failureKind(status: number, body: unknown): 'quota' | 'error' {
  const error = asRecord(asRecord(body)?.error);
  const details = [error?.code, error?.status, error?.message]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');
  return status === 429 || /quota|rate[\s_-]?limit|resource_exhausted|too many requests/i.test(details)
    ? 'quota'
    : 'error';
}

function failureMessage(status: number, kind: 'quota' | 'error'): string {
  if (kind === 'quota') return 'Quota or rate limit reached.';
  if (status === 401 || status === 403) return 'Authentication or permission failed.';
  if (status === 400) return 'Provider rejected the request.';
  if (status >= 500) return 'Provider service error.';
  return `Provider request failed (HTTP ${status}).`;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  fetchImpl: FetchImplementation,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/** Make a provider request without ever putting the API key in a URL. */
async function requestProvider(
  provider: AiProviderName,
  config: ProviderConfig,
  url: string,
  init: RequestInit,
  fetchImpl: FetchImplementation,
  timeoutMs: number,
): Promise<unknown> {
  const headers = new Headers(init.headers);
  if (provider === 'gemini') headers.set('x-goog-api-key', config.key);
  else headers.set('Authorization', `Bearer ${config.key}`);

  let response: Response;
  try {
    response = await fetchWithTimeout(fetchImpl, url, { ...init, headers }, timeoutMs);
  } catch (caught) {
    if (caught instanceof ProviderFailure) throw caught;
    if (caught instanceof Error && caught.name === 'AbortError') throw new ProviderFailure('Provider request timed out.');
    throw new ProviderFailure('Provider network request failed.');
  }

  const body = await readJson(response);
  if (!response.ok) {
    const kind = failureKind(response.status, body);
    throw new ProviderFailure(failureMessage(response.status, kind), kind, response.status);
  }
  return body;
}

function responseText(provider: AiProviderName, body: unknown): string {
  const root = asRecord(body);
  if (provider === 'gemini') {
    const candidate = Array.isArray(root?.candidates) ? asRecord(root.candidates[0]) : null;
    const content = asRecord(candidate?.content);
    const parts = Array.isArray(content?.parts) ? content.parts : [];
    return parts.map((part) => {
      const value = asRecord(part)?.text;
      return typeof value === 'string' ? value : '';
    }).join('');
  }
  const choice = Array.isArray(root?.choices) ? asRecord(root.choices[0]) : null;
  const message = asRecord(choice?.message);
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      const value = asRecord(part)?.text;
      return typeof value === 'string' ? value : '';
    }).join('');
  }
  return '';
}

function normalizeModelId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const id = trimmed.startsWith('models/') ? trimmed.slice('models/'.length) : trimmed;
  return id || null;
}

/**
 * Discover a model available to the current key. No model name is configured
 * by ApplyKit or required in Netlify; the provider's own model list is used.
 */
async function resolveProviderModel(
  provider: AiProviderName,
  config: ProviderConfig,
  fetchImpl: FetchImplementation,
  timeoutMs: number,
): Promise<string> {
  const url = provider === 'openai'
    ? 'https://api.openai.com/v1/models'
    : provider === 'grok'
      ? 'https://api.x.ai/v1/models'
      : 'https://generativelanguage.googleapis.com/v1beta/models';
  const body = await requestProvider(provider, config, url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  }, fetchImpl, timeoutMs);
  const root = asRecord(body);
  const entries = provider === 'gemini'
    ? Array.isArray(root?.models) ? root.models : []
    : Array.isArray(root?.data) ? root.data : [];

  for (const entry of entries) {
    const record = asRecord(entry);
    const methods = record?.supportedGenerationMethods;
    if (provider === 'gemini' && Array.isArray(methods) && methods.length > 0 && !methods.includes('generateContent')) continue;
    const id = normalizeModelId(
      typeof entry === 'string'
        ? entry
        : provider === 'gemini'
          ? record?.name
          : record?.id,
    );
    if (id) return id;
  }
  throw new ProviderFailure('Provider returned no usable models for this API key.');
}

async function callProvider(
  provider: AiProviderName,
  config: ProviderConfig,
  model: string,
  prompt: string,
  fetchImpl: FetchImplementation,
  timeoutMs: number,
  options: { maxTokens?: number; temperature?: number; clean?: boolean } = {},
): Promise<{ text: string; usage: AiUsage }> {
  const url = provider === 'gemini'
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    : provider === 'openai'
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://api.x.ai/v1/chat/completions';
  const maxTokens = options.maxTokens ?? 1200;
  if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 8000) throw new ProviderFailure('Invalid provider output-token limit.');
  const temperature = options.temperature ?? 0.4;
  const body = provider === 'gemini'
    ? {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      }
    : {
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature,
        max_tokens: maxTokens,
      };
  const responseBody = await requestProvider(provider, config, url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, fetchImpl, timeoutMs);
  try {
    const root = asRecord(responseBody);
    const rawUsage = asRecord(provider === 'gemini' ? root?.usageMetadata : root?.usage);
    const numberField = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
    const text = responseText(provider, responseBody);
    const cleaned = options.clean === false
      ? text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
      : cleanAiSuggestion(text);
    if (!cleaned) throw new Error('empty provider response');
    return {
      text: cleaned,
      usage: {
        promptTokens: numberField(rawUsage?.promptTokenCount ?? rawUsage?.prompt_tokens),
        completionTokens: numberField(rawUsage?.candidatesTokenCount ?? rawUsage?.completion_tokens),
        totalTokens: numberField(rawUsage?.totalTokenCount ?? rawUsage?.total_tokens),
        costUsd: null,
      },
    };
  } catch {
    throw new ProviderFailure('Provider returned an unreadable or empty response.');
  }
}

async function emit(onEvent: ((event: AiProviderEvent) => void | Promise<void>) | undefined, event: AiProviderEvent) {
  if (!onEvent) return;
  try {
    await onEvent(event);
  } catch {
    // Logging must never change the user's suggestion result.
  }
}

/**
 * Try configured providers in order, recording only safe error/quota metadata.
 * No prompt, profile, uploaded document, API key, or provider response is logged.
 */
async function generatePrompt(
  prompt: string,
  options: {
    env?: Environment;
    fetchImpl?: FetchImplementation;
    onEvent?: (event: AiProviderEvent) => void | Promise<void>;
    timeoutMs?: number;
    maxTokens?: number;
    temperature?: number;
    clean?: boolean;
  } = {},
): Promise<AiProviderResult> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const autoFallback = env.AI_AUTO_FALLBACK?.trim().toLowerCase() !== 'false' && env.AI_AUTO_FALLBACK?.trim() !== '0';
  const order = providerOrder(env);
  const failed: AiProviderName[] = [];
  let configured = 0;

  for (const provider of order) {
    const config = providerConfig(provider, env);
    if (!config) continue;
    configured += 1;
    try {
      const model = await resolveProviderModel(provider, config, fetchImpl, timeoutMs);
      const result = await callProvider(provider, config, model, prompt, fetchImpl, timeoutMs, {
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        clean: options.clean,
      });
      if (failed.length) {
        await emit(options.onEvent, {
          provider,
          eventType: 'fallback',
          message: `Suggestion completed after ${failed.join(', ')} failed.`,
          metadata: { attempted: failed.join(',') },
        });
      }
      return { text: result.text, provider, fallback: failed.length > 0, usage: result.usage };
    } catch (caught) {
      const failure = caught instanceof ProviderFailure
        ? caught
        : new ProviderFailure('Provider request failed.');
      failed.push(provider);
      await emit(options.onEvent, {
        provider,
        eventType: failure.kind,
        message: failure.message,
        metadata: failure.status ? { status: failure.status } : {},
      });
      if (!autoFallback) break;
    }
  }

  if (!configured) {
    await emit(options.onEvent, {
      provider: 'system',
      eventType: 'unavailable',
      message: 'No valid AI provider API key is configured.',
    });
    throw new AiUnavailableError('No AI provider is configured.');
  }
  throw new AiUnavailableError('All configured AI providers are unavailable.');
}

/** Existing CV/cover-letter suggestion API with the same provider safeguards. */
export async function generateAiSuggestion(
  request: AiRequest,
  options: {
    env?: Environment;
    fetchImpl?: FetchImplementation;
    onEvent?: (event: AiProviderEvent) => void | Promise<void>;
    timeoutMs?: number;
  } = {},
): Promise<AiProviderResult> {
  return generatePrompt(buildAiPrompt(request), { ...options, clean: true, maxTokens: 1200 });
}

/**
 * Raw-text provider entry point for explicitly gated paid workflows. Prompt and
 * source text are never logged; callers must enforce activation, reservation,
 * input limits, and budget before invoking this function.
 */
export async function generateAiText(
  prompt: string,
  options: {
    env?: Environment;
    fetchImpl?: FetchImplementation;
    onEvent?: (event: AiProviderEvent) => void | Promise<void>;
    timeoutMs?: number;
    maxTokens?: number;
    temperature?: number;
  } = {},
): Promise<AiProviderResult> {
  if (!prompt.trim()) throw new AiUnavailableError('A provider prompt is required.');
  return generatePrompt(prompt, { ...options, clean: false });
}
