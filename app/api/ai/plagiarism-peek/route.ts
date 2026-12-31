import { createHash } from 'node:crypto';
import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { AiInputError } from '@/lib/ai-policy';
import { countWords, distinctiveQueries } from '@/lib/ai-shared';
import { generateAiText } from '@/lib/server/ai-providers';
import { decideAiTier, getAiTierFlags } from '@/lib/server/ai-tiers';
import { getServerSupabase, getRequestUser } from '@/lib/server-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Founder-set free tier: the first 500 words are AI-checked for free. */
const FREE_WORDS = 500;
const PREVIEW_ESTIMATED_COST_USD = 0.02;
const HOURLY_LIMIT = 5;
const SERPER_ENDPOINT = 'https://google.serper.dev/search';

type SerperResult = { title?: string; link?: string; snippet?: string };

async function webFindings(queries: string[]): Promise<string> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) throw new ApiError('Web search is not configured on this deployment, so the AI similarity preview cannot run. Nothing was charged.', 503);
  const findings: string[] = [];
  for (const query of queries) {
    try {
      const response = await fetch(SERPER_ENDPOINT, {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, num: 3 }),
      });
      if (!response.ok) continue;
      const data = await response.json().catch(() => null) as { organic?: SerperResult[] } | null;
      for (const item of (data?.organic ?? []).slice(0, 3)) {
        if (!item?.title) continue;
        findings.push(`- "${item.title}" (${item.link ?? 'no link'}): ${(item.snippet ?? '').slice(0, 200)}`);
      }
    } catch {
      // A single failed query must not fail the whole preview.
    }
  }
  return findings.length ? findings.join('\n') : '';
}

function buildPeekPrompt(text: string, findings: string): string {
  return [
    'You are helping a writer review quoted-phrase web-similarity findings for the text below.',
    'The search results section lists web matches found for distinctive phrases from the text (verbatim findings only).',
    'Write a plain-language report: which phrases matched existing web pages, how close each match is,',
    'and whether a citation seems missing. Label the first line exactly',
    '"WEB-SIMILARITY PREVIEW — not Turnitin-equivalent; verify every finding manually".',
    'Report only matches listed in the findings. If the findings list is empty, say that no verbatim matches were found.',
    'No similarity percentage and no AI-detection claim.',
    'TEXT:',
    text,
    'FINDINGS:',
    findings || '(no findings supplied)',
  ].join('\n');
}

/**
 * Free AI plagiarism peek: the first 500 words of the submitted text are
 * searched against the public web (distinctive-phrase queries) and the
 * findings are reviewed by the AI provider. Two-tier routing (invisible to
 * visitors): free tier = founder's free-tier keys, no budget accounting;
 * reserve = budget-counted when free keys are exhausted or disabled. The
 * admin toggle for the plagiarism-report unit governs the free tier here.
 * Exact-input cached, rate-limited, honestly labelled.
 */
export async function POST(request: Request) {
  let supabase: ReturnType<typeof getServerSupabase> | null = null;
  let userId = '';
  try {
    const user = await getRequestUser(request);
    userId = user.id;
    supabase = getServerSupabase();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const words = countWords(text);
    if (words < 20) throw new AiInputError('Paste at least 20 words for a meaningful similarity preview.');
    if (words > FREE_WORDS) throw new AiInputError(`The free AI preview covers the first ${FREE_WORDS} words. The full AI web-similarity report (1 credit per 3,000-word block) covers any length.`);

    const inputHash = createHash('sha256').update(text.replace(/\s+/g, ' ').toLowerCase()).digest('hex');
    const cached = await supabase.rpc('get_ai_generation_cache', { p_unit: 'plagiarism-peek', p_input_hash: inputHash }) as unknown as { data: string | null; error: { message: string } | null };
    if (!cached.error && cached.data) {
      return Response.json({ report: cached.data, cached: true, queries: distinctiveQueries(text) }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const tier = decideAiTier(await getAiTierFlags(), 'plagiarism-report');
    if (tier === 'none') throw new ApiError('The AI similarity preview is not available yet. It stays clearly marked until the founder enables a tier for it.', 409);

    let remaining: number | null = null;
    if (tier === 'free') {
      // Rate limit without budget accounting; zero-cost rows keep the limiter
      // honest while the reserve budget stays untouched.
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recent = await supabase.from('ai_text_previews').select('id')
        .eq('user_id', userId).gte('created_at', oneHourAgo);
      if (recent.error) throw new Error(recent.error.message);
      if ((recent.data ?? []).length >= HOURLY_LIMIT) {
        throw new ApiError('You have used all five free AI previews for this hour. Try again later.', 429);
      }
      remaining = HOURLY_LIMIT - (recent.data ?? []).length - 1;
    } else {
      const claim = await supabase.rpc('claim_ai_text_preview', {
        p_user_id: userId,
        p_unit: 'plagiarism-peek',
        p_estimated_cost_usd: PREVIEW_ESTIMATED_COST_USD,
      }) as unknown as { data: number | null; error: { message: string } | null };
      if (claim.error) {
        if (/monthly AI budget reached/i.test(claim.error.message)) {
          return Response.json({ fallback: 'budget', message: 'The monthly AI budget is used up, so the free preview is paused right now. Try again later.' }, { headers: { 'Cache-Control': 'no-store' } });
        }
        if (/rate limit/i.test(claim.error.message)) throw new ApiError('You have used all five free AI previews for this hour. Try again later.', 429);
        if (/confirmed user/i.test(claim.error.message)) throw new ApiError('Confirm your email address first, then the free AI preview unlocks.', 403);
        throw new Error(claim.error.message);
      }
      remaining = claim.data;
    }

    const queries = distinctiveQueries(text);
    let findings: string;
    try {
      findings = await webFindings(queries);
    } catch (caught) {
      // Free tier without a search key escalates to the reserve tier, which
      // has the same requirement — so the error stays honest here too.
      if (tier === 'free' && caught instanceof ApiError) throw caught;
      throw caught;
    }
    try {
      const result = await generateAiText(buildPeekPrompt(text, findings), { maxTokens: 700, temperature: 0.2 });
      if (tier === 'free') {
        await supabase.from('ai_text_previews').insert({ user_id: userId, unit: 'plagiarism-peek', estimated_cost_usd: 0 });
      }
      await supabase.rpc('put_ai_generation_cache', {
        p_unit: 'plagiarism-peek',
        p_input_hash: inputHash,
        p_provider: result.provider,
        p_model: null,
        p_output: result.text,
      });
      return Response.json({ report: result.text, cached: false, queries, remainingPreviews: remaining }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AiUnavailableError') {
        return Response.json({ error: 'No AI provider is configured right now, so the preview cannot run. Nothing was changed or charged.' }, { status: 503 });
      }
      throw caught;
    }
  } catch (caught) {
    if (caught instanceof AiInputError) return apiErrorResponse(new ApiError(caught.message, 400));
    return apiErrorResponse(caught);
  }
}
