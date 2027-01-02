import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AiBudgetError,
  AiLockedError,
  AiRateLimitError,
  aiInputHash,
  runAiGeneration,
  type AiDatabase,
} from '@/lib/server/ai-generation';
import { AiInputError } from '@/lib/ai-policy';

const userId = '22222222-2222-4222-8222-222222222222';
const downloadId = '33333333-3333-4333-8333-333333333333';

type RpcCall = { name: string; params: Record<string, unknown> };

function makeDb(options: {
  download?: Record<string, unknown> | null;
  cached?: string | null;
  rpcPlan?: (name: string, params: Record<string, unknown>) => { data: unknown; error: { message: string } | null } | undefined;
} = {}) {
  const calls: RpcCall[] = [];
  const db: AiDatabase = {
    async rpc(name, params) {
      calls.push({ name, params });
      const planned = options.rpcPlan?.(name, params);
      if (planned) return planned as never;
      if (name === 'get_ai_generation_cache') return { data: options.cached ?? null, error: null } as never;
      if (name === 'assert_provider_unit_active') return { data: null, error: null } as never;
      if (name === 'claim_ai_generation') return { data: 'usage-1', error: null } as never;
      if (name === 'put_ai_generation_cache') return { data: true, error: null } as never;
      if (name === 'release_provider_unit_usage') return { data: true, error: null } as never;
      return { data: null, error: null } as never;
    },
    from() {
      return {
        select() {
          const chain: {
            eq: (column: string, value: string | number) => unknown;
            gte: (column: string, value: string) => Promise<{ data: Array<Record<string, unknown>>; error: null }>;
            maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: null }>;
          } = {
            eq: (_column, _value) => ({
              eq: () => ({ maybeSingle: async () => ({ data: options.download ?? null, error: null }) }),
              gte: async () => ({ data: [], error: null }),
              maybeSingle: async () => ({ data: options.download ?? null, error: null }),
            }),
            gte: async () => ({ data: [], error: null }),
            maybeSingle: async () => ({ data: options.download ?? null, error: null }),
          };
          return chain;
        },
      } as never;
    },
  };
  return { db, calls };
}

const reservedDownload = { id: downloadId, user_id: userId, tool: 'ai-summary', status: 'reserved', page_count: 42, input_kind: 'words' };
const sourceText = Array.from({ length: 42 }, (_, index) => `word${index}`).join(' ');

const baseDeps = (db: AiDatabase, overrides: Record<string, unknown> = {}) => ({
  db,
  userId,
  tierFlags: { freeEnabled: false, reserveEnabled: true, freeUnits: {}, reserveUnits: { 'ai-summary': true } },
  generate: async () => ({ text: 'AI SUMMARY — generated from your text\n\nSummary body.', provider: 'openai' as const, fallback: false, usage: { totalTokens: 100, costUsd: null } }),
  ...overrides,
});

describe('paid AI generation orchestration (mocked provider)', () => {
  it('asserts, checks the cache, claims budget, calls the provider, then caches — in order', async () => {
    const { db, calls } = makeDb({ download: reservedDownload });
    const outcome = await runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db));
    expect(outcome.cached).toBe(false);
    expect(outcome.text).toContain('AI SUMMARY');
    expect(calls.map((call) => call.name)).toEqual([
      'assert_provider_unit_active',
      'get_ai_generation_cache',
      'claim_ai_generation',
      'put_ai_generation_cache',
    ]);
    const claim = calls.find((call) => call.name === 'claim_ai_generation')!;
    expect(claim.params).toMatchObject({ p_download_id: downloadId, p_unit: 'ai-summary', p_input_count: 42, p_idempotency_key: downloadId });
  });

  it('serves an exact-input cache hit without claiming budget or calling the provider', async () => {
    const { db, calls } = makeDb({ download: reservedDownload, cached: 'Cached summary body.' });
    let providerCalls = 0;
    const outcome = await runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db, { generate: async () => { providerCalls += 1; throw new Error('must not be called'); } }));
    expect(outcome).toMatchObject({ text: 'Cached summary body.', provider: 'cache', cached: true });
    expect(calls.map((call) => call.name)).not.toContain('claim_ai_generation');
    expect(calls.map((call) => call.name)).not.toContain('put_ai_generation_cache');
    expect(providerCalls).toBe(0);
  });

  it('produces the same hash for equivalent input and different hashes for different input', () => {
    const first = aiInputHash('paraphraser', { unit: 'paraphraser', text: '  Hello world.  ' });
    const second = aiInputHash('paraphraser', { unit: 'paraphraser', text: 'Hello world.\n' });
    const third = aiInputHash('paraphraser', { unit: 'paraphraser', text: 'Goodbye world.' });
    expect(first).toBe(second);
    expect(first).not.toBe(third);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(createHash('sha256').update('x').digest('hex')).not.toBe(first);
  });

  it('reverses the budget claim and surfaces the error when the provider fails', async () => {
    const { db, calls } = makeDb({ download: reservedDownload });
    await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db, {
      generate: async () => { throw new Error('provider exploded'); },
    }))).rejects.toThrow('provider exploded');
    expect(calls.map((call) => call.name)).toContain('release_provider_unit_usage');
    expect(calls.map((call) => call.name)).not.toContain('put_ai_generation_cache');
  });

  it('raises AiBudgetError (kill-switch) when the global budget claim is refused', async () => {
    const { db, calls } = makeDb({
      download: reservedDownload,
      rpcPlan: (name) => name === 'claim_ai_generation' ? { data: null, error: { message: 'monthly AI budget reached' } } : undefined,
    });
    await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db)))
      .rejects.toBeInstanceOf(AiBudgetError);
    expect(calls.map((call) => call.name)).not.toContain('release_provider_unit_usage');
  });

  it('raises AiLockedError when the provider unit is not active', async () => {
    const { db } = makeDb({
      download: reservedDownload,
      rpcPlan: (name) => name === 'assert_provider_unit_active' ? { data: null, error: { message: 'provider unit is locked or inactive' } } : undefined,
    });
    await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db)))
      .rejects.toBeInstanceOf(AiLockedError);
  });

  it('rate-limits the twelfth generation in a rolling hour, before any claim', async () => {
    const { db, calls } = makeDb({ download: reservedDownload });
    const rateDb: AiDatabase = {
      async rpc(name, params) {
        return db.rpc(name, params);
      },
      from(name: string) {
        return {
          select() {
            const standardChain = () => {
              const eqChain: {
                eq: (column: string, value: string | number) => unknown;
                gte: (column: string, value: string) => Promise<{ data: Array<Record<string, unknown>>; error: null }>;
                maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: null }>;
              } = {
                eq: (column, value) => ({
                  eq: () => ({ maybeSingle: async () => ({ data: name === 'downloads' ? reservedDownload : null, error: null }) }),
                  gte: async () => ({ data: [], error: null }),
                  maybeSingle: async () => ({ data: name === 'downloads' ? reservedDownload : null, error: null }),
                }),
                gte: async () => ({ data: [], error: null }),
                maybeSingle: async () => ({ data: name === 'downloads' ? reservedDownload : null, error: null }),
              };
              return eqChain;
            };
            return {
              eq(column: string, value: string | number) {
                if (name === 'provider_unit_usage' && column === 'user_id' && value === userId) {
                  return { gte: async () => ({ data: Array.from({ length: 12 }, (_, index) => ({ id: `row-${index}` })), error: null }) };
                }
                return standardChain().eq(column, value);
              },
              gte: standardChain().gte,
              maybeSingle: standardChain().maybeSingle,
            } as never;
          },
        } as never;
      },
    };
    await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(rateDb)))
      .rejects.toBeInstanceOf(AiRateLimitError);
    expect(calls.map((call) => call.name)).not.toContain('claim_ai_generation');
  });

  it('rejects reservations that do not match the server-counted word total', async () => {
    const { db, calls } = makeDb({ download: { ...reservedDownload, page_count: 41 } });
    await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db)))
      .rejects.toBeInstanceOf(AiInputError);
    expect(calls.map((call) => call.name)).not.toContain('claim_ai_generation');
  });

  it('rejects wrong-tool or released reservations', async () => {
    for (const download of [
      { ...reservedDownload, tool: 'translate_block' },
      { ...reservedDownload, status: 'consumed' },
      null,
    ]) {
      const { db } = makeDb({ download });
      await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: sourceText }, baseDeps(db)))
        .rejects.toBeInstanceOf(AiInputError);
    }
  });

  it('enforces the per-unit word ceiling before touching the database', async () => {
    const { db, calls } = makeDb({ download: reservedDownload });
    const tooLong = Array.from({ length: 5001 }, (_, index) => `w${index}`).join(' ');
    await expect(runAiGeneration(downloadId, { unit: 'ai-summary', text: tooLong }, baseDeps(db)))
      .rejects.toThrow(/5,000 words/);
    expect(calls).toHaveLength(0);
  });
});
