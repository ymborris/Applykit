import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { AiInputError } from '@/lib/ai-policy';
import { countWords } from '@/lib/server/ai-generation';
import { generateAiText } from '@/lib/server/ai-providers';
import { paraphrasePrompt } from '@/lib/server/ai-tasks';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PREVIEW_WORDS = 125;
/** Rough worst-case provider cost used for budget accounting of free previews. */
const PREVIEW_ESTIMATED_COST_USD = 0.01;

/**
 * Free paraphrase preview: signed-in accounts only, max 125 words, five per
 * rolling hour, counted against the monthly AI budget. It uses the same
 * provider as the paid paraphraser, so it stays unavailable while that unit
 * is locked — no fake output is ever returned.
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

    const assert = await supabase.rpc('assert_provider_unit_active', { p_unit: 'paraphraser' });
    if (assert.error) throw new ApiError('The paraphraser is not available yet. It stays clearly marked until the platform AI budget is approved.', 409);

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

    try {
      const result = await generateAiText(paraphrasePrompt({ unit: 'paraphraser', text }), {
        maxTokens: 400,
        temperature: 0.5,
      });
      return Response.json({ output: result.text, provider: result.provider, remainingPreviews: claim.data }, { headers: { 'Cache-Control': 'no-store' } });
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
