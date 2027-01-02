import { createHash } from 'node:crypto';
import { AiInputError } from '@/lib/ai-policy';
import { AiUnavailableError, generateAiText } from '@/lib/server/ai-providers';
import { aiUnitSpec, type AiGenerationInput } from '@/lib/server/ai-tasks';
import { getAiPromptOverride } from '@/lib/server/site-settings';
import { decideAiTier, getAiTierFlags, type AiTierFlags } from '@/lib/server/ai-tiers';
import { countWords } from '@/lib/ai-shared';

export { countWords };

export class AiBudgetError extends Error {
  constructor(message = 'monthly AI budget reached') {
    super(message);
    this.name = 'AiBudgetError';
  }
}

export class AiLockedError extends Error {
  constructor(message = 'This AI feature is locked or inactive.') {
    super(message);
    this.name = 'AiLockedError';
  }
}

export class AiRateLimitError extends Error {
  constructor(message = 'AI rate limit reached; try again in a few minutes.') {
    super(message);
    this.name = 'AiRateLimitError';
  }
}

/** Server-side per-user generation ceiling per rolling hour (cache hits excluded). */
export const AI_GENERATIONS_PER_HOUR = 12;

export type AiDatabase = {
  /** RPC helper mirroring supabase.rpc(name, params) → { data, error }. */
  rpc<TResult>(name: string, params: Record<string, unknown>): Promise<{ data: TResult | null; error: { message: string } | null }>;
  from(name: string): {
    select(columns: string): {
      eq(column: string, value: string | number): {
        eq(column: string, value: string | number): {
          gte(column: string, value: string): Promise<{ data: Array<Record<string, unknown>> | null; error: { message: string } | null }>;
          maybeSingle(): Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
        };
        gte(column: string, value: string): Promise<{ data: Array<Record<string, unknown>> | null; error: { message: string } | null }>;
        maybeSingle(): Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
      };
    };
  };
};

export type AiGenerationDeps = {
  /** Optional pre-fetched tier flags (tests inject them to stay hermetic). */
  tierFlags?: AiTierFlags;
  db: AiDatabase;
  userId: string;
  now?: () => Date;
  generate?: typeof generateAiText;
  /** Rolling-hour generation count including the candidate call. */
  hourlyLimit?: number;
};

export type AiGenerationOutcome = {
  text: string;
  provider: string;
  cached: boolean;
  /** Set when the monthly budget cap converted the call into a free fallback. */
  fallback?: 'budget';
  /** Order marker for tests: what happened, in order. */
  steps?: string[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeInput(unit: string, input: AiGenerationInput): string {
  return JSON.stringify({
    unit,
    text: input.text.replace(/\r/g, '').trim(),
    topic: (input.topic ?? '').replace(/\r/g, '').trim(),
  });
}

export function aiInputHash(unit: string, input: AiGenerationInput): string {
  return createHash('sha256').update(normalizeInput(unit, input)).digest('hex');
}

/**
 * Deterministic orchestration for paid AI generations. The caller has already
 * authorized the download (credit/pass/owner); this function binds that
 * reservation to the exact input, checks the cache, claims budget atomically,
 * calls the provider, and releases the claim on failure.
 *
 * Order guarantee (tested): assert → rate limit → cache → claim → call → cache
 * store. A failure after the claim releases the usage so no budget is consumed.
 */
export async function runAiGeneration(downloadId: string, input: AiGenerationInput, deps: AiGenerationDeps): Promise<AiGenerationOutcome> {
  const spec = aiUnitSpec(input.unit);
  const steps: string[] = [];
  if (!UUID_PATTERN.test(downloadId)) throw new AiInputError('A valid AI download reservation is required.');
  const text = input.text ?? '';
  if (!text.trim()) throw new AiInputError('Provide the text to process.');
  const words = countWords(text);
  if (words < 1 || words > spec.maxWords) {
    throw new AiInputError(`This AI feature accepts up to ${spec.maxWords.toLocaleString('en-US')} words.`);
  }

  const db = deps.db;
  const now = deps.now ?? (() => new Date());

  // 1. The download reservation must exist, belong to the caller, and match
  //    the server-counted word total for this exact unit.
  steps.push('load-download');
  const { data: download, error: downloadError } = await db.from('downloads')
    .select('id,user_id,tool,status,page_count,input_kind')
    .eq('id', downloadId).eq('user_id', deps.userId).maybeSingle();
  if (downloadError) throw new Error(downloadError.message);
  if (!download || download.tool !== input.unit || download.status !== 'reserved'
    || Number(download.page_count) !== words || download.input_kind !== 'words') {
    throw new AiInputError('The AI reservation is missing or changed. Start the export again.');
  }

  // 2. Two-tier gate (invisible to visitors): the free tier runs on the
  //    founder's own free-tier keys with no budget accounting; the reserve is
  //    the measured-cost/budget system. A reserve-tier unit must pass the
  //    existing activation assert; a free-tier unit needs no spike.
  steps.push('tier-check');
  const tierFlags = deps.tierFlags ?? await getAiTierFlags();
  let tier = decideAiTier(tierFlags, input.unit);
  if (tier === 'reserve') {
    const assertResult = await db.rpc('assert_provider_unit_active', { p_unit: input.unit });
    if (assertResult.error) throw new AiLockedError('This AI feature is not available right now.');
  } else if (tier === 'none') {
    throw new AiLockedError('This AI feature is not available right now.');
  }

  // 3. Rolling-hour per-user rate limit.
  steps.push('rate-limit');
  const oneHourAgo = new Date(now().getTime() - 60 * 60 * 1000).toISOString();
  const { data: recent, error: recentError } = await db.from('provider_unit_usage')
    .select('id')
    .eq('user_id', deps.userId)
    .gte('created_at', oneHourAgo);
  if (recentError) throw new Error(recentError.message);
  const hourlyLimit = deps.hourlyLimit ?? AI_GENERATIONS_PER_HOUR;
  if ((recent ?? []).length >= hourlyLimit) throw new AiRateLimitError();

  // 4. Exact-input cache. A hit never claims budget or calls the provider.
  const inputHash = aiInputHash(input.unit, input);
  steps.push('cache-lookup');
  const cachedResult = await db.rpc<string>('get_ai_generation_cache', { p_unit: input.unit, p_input_hash: inputHash });
  if (cachedResult.error) throw new Error(cachedResult.error.message);
  if (typeof cachedResult.data === 'string' && cachedResult.data.trim()) {
    steps.push('cache-hit');
    return { text: cachedResult.data, provider: 'cache', cached: true, steps };
  }

  // 5. Reservation. Both tiers claim the per-unit usage (idempotency,
  //    reservation, and pass caps always apply — the visitor pays credits
  //    either way). Only the reserve tier adds budget accounting.
  let claimed = false;
  async function claimUsage() {
    const claim = tier === 'reserve'
      ? await db.rpc<string>('claim_ai_generation', {
        p_user_id: deps.userId,
        p_download_id: downloadId,
        p_unit: input.unit,
        p_idempotency_key: downloadId,
        p_input_count: words,
      })
      : await db.rpc<string>('claim_provider_unit_usage', {
        p_user_id: deps.userId,
        p_download_id: downloadId,
        p_unit: input.unit,
        p_idempotency_key: downloadId,
        p_input_count: words,
      });
    if (claim.error) {
      if (/monthly AI budget reached/i.test(claim.error.message)) {
        steps.push('budget-fallback');
        throw new AiBudgetError(claim.error.message);
      }
      throw new Error(claim.error.message);
    }
    claimed = true;
  }

  // 6. Provider call. Any failure releases the usage claim (reverse-on-failure)
  //    so the reserved budget estimate is not stranded. A free-tier provider
  //    failure (quota exhausted or outage) escalates to the reserve tier when
  //    it is active, instead of failing the tool.
  try {
    const generate = deps.generate ?? generateAiText;
    // Founder-set per-unit prompt guidance (site_settings key
    // ai_prompt_overrides) is appended after the built-in anti-fabrication
    // instructions, so the overrides can adjust tone and formatting but never
    // weaken the honesty rules.
    const guidance = await getAiPromptOverride(input.unit);
    const prompt = guidance ? `${spec.buildPrompt(input)}\nFOUNDER GUIDANCE (tone and formatting only; all rules above still apply):\n${guidance}` : spec.buildPrompt(input);
    let result;
    if (tier === 'free') {
      steps.push('provider-call-free');
      try {
        result = await generate(prompt, { maxTokens: spec.maxTokens, temperature: spec.temperature });
      } catch (freeError) {
        const quotaLike = freeError instanceof Error && freeError.name === 'AiUnavailableError';
        if (!quotaLike || !(tierFlags.reserveEnabled && tierFlags.reserveUnits[input.unit])) throw freeError;
        steps.push('escalate-reserve');
        tier = 'reserve';
        await claimUsage();
        result = await generate(prompt, { maxTokens: spec.maxTokens, temperature: spec.temperature });
      }
    } else {
      steps.push('claim');
      await claimUsage();
      steps.push('provider-call');
      result = await generate(prompt, { maxTokens: spec.maxTokens, temperature: spec.temperature });
    }
    steps.push('cache-store');
    await db.rpc('put_ai_generation_cache', {
      p_unit: input.unit,
      p_input_hash: inputHash,
      p_provider: result.provider,
      p_model: null,
      p_output: result.text,
    });
    steps.push('complete');
    return { text: result.text, provider: result.provider, cached: false, steps };
  } catch (caught) {
    if (claimed) {
      steps.push('release');
      await db.rpc('release_provider_unit_usage', { p_download_id: downloadId, p_user_id: deps.userId }).catch(() => undefined);
    }
    throw caught;
  }
}

/** Quote error when no AI provider key is configured (honest 503, no fake text). */
export function isAiUnavailable(caught: unknown): caught is AiUnavailableError {
  return caught instanceof AiUnavailableError;
}
