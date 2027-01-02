import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { AiInputError } from '@/lib/ai-policy';
import { countWords } from '@/lib/ai-shared';
import { generateAiText } from '@/lib/server/ai-providers';
import { paraphrasePrompt } from '@/lib/server/ai-tasks';
import { decideAiTier, getAiTierFlags } from '@/lib/server/ai-tiers';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PREVIEW_WORDS = 125;
/** Rough worst-case provider cost used for budget accounting of free previews. */
const PREVIEW_ESTIMATED_COST_USD = 0.01;
const HOURLY_LIMIT = 5;

/**
 * Free paraphrase preview: signed-in accounts only, max 125 words, five per
 * rolling hour. Two-tier routing (invisible to visitors): when the founder's
 * free-tier keys cover the paraphraser, the preview runs with NO budget
 * accounting; otherwise the measured reserve path (budget-counted) is used.
 * Rate limiting applies in both tiers. No fake output is ever returned.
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
    if (words < 1) throw new AiInputError('Paste a sentence to preview the paraphraser.');
    if (words > PREVIEW_WORDS) throw new AiInputError(`The free preview accepts up to ${PREVIEW_WORDS} words. Use the paid paraphrase for longer text.`);

    const tier = decideAiTier(await getAiTierFlags(), 'paraphraser');
    if (tier === 'none') throw new ApiError('The paraphraser is not available yet. It stays clearly marked until the founder enables a tier for it.', 409);

    if (tier === 'free') {
      // Rate limit without budget accounting: count the rolling-hour window
      // directly and record a zero-cost row so the limiter state stays honest.
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recent = await supabase.from('ai_text_previews').select('id')
        .eq('user_id', userId).gte('created_at', oneHourAgo);
      if (recent.error) throw new Error(recent.error.message);
      if ((recent.data ?? []).length >= HOURLY_LIMIT) {
        throw new ApiError('You have used all five free previews for this hour. Try again later or use the paid paraphrase.', 429);
      }
      const output = await runProvider(text);
      if (output) {
        await supabase.from('ai_text_previews').insert({ user_id: userId, unit: 'paraphraser', estimated_cost_usd: 0 });
        return Response.json({ output: output.text, provider: output.provider, remainingPreviews: HOURLY_LIMIT - (recent.data ?? []).length - 1 }, { headers: { 'Cache-Control': 'no-store' } });
      }
      // Free tier unavailable (quota exhausted) → escalate to the reserve.
    }

    const claim = await supabase.rpc('claim_ai_text_preview', {
      p_user_id: userId,
      p_unit: 'paraphraser',
      p_estimated_cost_usd: PREVIEW_ESTIMATED_COST_USD,
    }) as unknown as { data: number | null; error: { message: string } | null };
    if (claim.error) {
      if (/monthly AI budget reached/i.test(claim.error.message)) {
        return Response.json({ fallback: 'budget', output: null, message: 'The monthly AI budget is used up, so the free preview is paused right now.' }, { headers: { 'Cache-Control': 'no-store' } });
      }
      if (/rate limit/i.test(claim.error.message)) throw new ApiError('You have used all five free previews for this hour. Try again later or use the paid paraphrase.', 429);
      throw new Error(claim.error.message);
    }

    const output = await runProvider(text);
    if (!output) {
      return Response.json({ error: 'No AI provider is configured right now, so the preview cannot run. Nothing was changed or charged.' }, { status: 503 });
    }
    return Response.json({ output: output.text, provider: output.provider, remainingPreviews: claim.data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    if (caught instanceof AiInputError) return apiErrorResponse(new ApiError(caught.message, 400));
    return apiErrorResponse(caught);
  }

  async function runProvider(text: string) {
    try {
      return await generateAiText(paraphrasePrompt({ unit: 'paraphraser', text }), { maxTokens: 400, temperature: 0.5 });
    } catch (caught) {
      const unavailable = caught instanceof Error && caught.name === 'AiUnavailableError';
      if (!unavailable) throw caught;
      return null;
    }
  }
}
