import { describe, expect, it } from 'vitest';
import { buildAiPrompt, parseAiRequest } from '@/lib/ai-policy';
import { AiUnavailableError, generateAiSuggestion } from '@/lib/server/ai-providers';
import type { AiProviderEvent } from '@/lib/server/ai-providers';

const request = { mode: 'cv', field: 'summary', profession: 'Accountant' } as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AI suggestion policy and provider fallback', () => {
  it('allows only appropriate wording fields and rejects factual fields', () => {
    expect(parseAiRequest(request)).toMatchObject(request);
    expect(parseAiRequest({ mode: 'cover-letter', field: 'coverLetter', profession: 'Accountant' })).toMatchObject({ field: 'coverLetter' });
    expect(() => parseAiRequest({ ...request, field: 'education' })).toThrow('not available');
    expect(() => parseAiRequest({ ...request, field: 'fullName' })).toThrow('not available');
    expect(() => parseAiRequest({ mode: 'cv', field: 'coverLetter', profession: 'Accountant' })).toThrow('not available');
    expect(() => parseAiRequest({ ...request, profession: '' })).toThrow('required');
  });

  it('explicitly excludes invented education, dates, and identity facts', () => {
    const prompt = buildAiPrompt(parseAiRequest(request));
    expect(prompt).toContain('Do not invent employers, degrees, qualifications, dates, duration of study');
    expect(prompt).toContain('Do not suggest education, degrees, or study duration');
  });

  it('discovers a model from the provider and does not require a model variable', async () => {
    let generationBody: { model?: string } | undefined;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.openai.com/v1/models') {
        return jsonResponse({ data: [{ id: 'provider-selected-openai-model' }] });
      }
      if (url === 'https://api.openai.com/v1/chat/completions') {
        generationBody = JSON.parse(String(init?.body)) as { model?: string };
        return jsonResponse({ choices: [{ message: { content: 'A discovered-model summary.' } }] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    const result = await generateAiSuggestion(parseAiRequest(request), {
      env: { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-openai' },
      fetchImpl,
    });
    expect(result).toMatchObject({ provider: 'openai', text: 'A discovered-model summary.' });
    expect(generationBody?.model).toBe('provider-selected-openai-model');
  });

  it('falls back to the next configured provider and records safe events', async () => {
    const events: AiProviderEvent[] = [];
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('openai')) {
        return jsonResponse({ error: { message: 'quota exceeded', code: 'quota_exceeded' } }, 429);
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        if (url.endsWith('/models')) {
          return jsonResponse({ models: [
            { name: 'models/not-for-generation', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/discovered-gemini-model', supportedGenerationMethods: ['generateContent'] },
          ] });
        }
        return jsonResponse({ candidates: [{ content: { parts: [{ text: 'A concise accountant summary.' }] } }] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    const result = await generateAiSuggestion(parseAiRequest(request), {
      env: {
        AI_PROVIDER_ORDER: 'openai,gemini,grok',
        OPENAI_API_KEY: 'test-openai',
        GEMINI_API_KEY: 'test-gemini',
        GROK_API_KEY: 'test-grok',
      },
      fetchImpl,
      onEvent: (event) => { events.push(event); },
    });
    expect(result).toMatchObject({ provider: 'gemini', fallback: true, text: 'A concise accountant summary.' });
    expect(calls).toHaveLength(3);
    expect(calls[2]).toContain('discovered-gemini-model:generateContent');
    expect(events.map((event) => event.eventType)).toEqual(['quota', 'fallback']);
    expect(events.every((event) => !event.message.includes('Accountant'))).toBe(true);
  });

  it('reports when every configured provider is unavailable', async () => {
    const events: AiProviderEvent[] = [];
    const fetchImpl = (async () => jsonResponse({ error: { message: 'service unavailable' } }, 503)) as typeof fetch;
    await expect(generateAiSuggestion(parseAiRequest(request), {
      env: { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-openai' },
      fetchImpl,
      onEvent: (event) => { events.push(event); },
    })).rejects.toBeInstanceOf(AiUnavailableError);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe('error');
  });

  it('does not call a provider when no key is configured', async () => {
    const events: AiProviderEvent[] = [];
    let called = false;
    const fetchImpl = (async () => { called = true; return new Response('{}'); }) as typeof fetch;
    await expect(generateAiSuggestion(parseAiRequest(request), {
      env: {}, fetchImpl, onEvent: (event) => { events.push(event); },
    })).rejects.toBeInstanceOf(AiUnavailableError);
    expect(called).toBe(false);
    expect(events).toEqual([expect.objectContaining({ provider: 'system', eventType: 'unavailable' })]);
  });
});
