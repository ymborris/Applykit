import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { AiInputError } from '@/lib/ai-policy';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { AiBudgetError, AiLockedError, AiRateLimitError, runAiGeneration, type AiDatabase } from '@/lib/server/ai-generation';
import { AI_UNIT_LABELS } from '@/lib/server/ai-tasks';
import { countWords } from '@/lib/ai-shared';
import { isProviderUnitKey } from '@/src/lib/v2-margins';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Paid AI generation inside an authorized download reservation. Account-gated,
 * activation-gated, budget-capped, exact-input cached, and rate-limited. The
 * monthly-budget cap converts into a deterministic-fallback response (never a
 * hard denial of the tool), and no provider key configuration is ever faked.
 */
export async function POST(request: Request) {
  let supabase: ReturnType<typeof getServerSupabase> | null = null;
  let userId = '';
  let downloadId = '';
  try {
    const user = await getRequestUser(request);
    userId = user.id;
    supabase = getServerSupabase();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    downloadId = typeof body?.downloadId === 'string' ? body.downloadId.trim() : '';
    const unit = typeof body?.unit === 'string' ? body.unit.trim() : '';
    if (!isProviderUnitKey(unit) || !AI_UNIT_LABELS[unit]) throw new AiInputError('This AI feature is not implemented.');
    const text = typeof body?.text === 'string' ? body.text : '';
    const topic = typeof body?.topic === 'string' ? body.topic.slice(0, 400) : undefined;
    if (!downloadId) throw new AiInputError('Start the AI export from the tool first.');

    const outcome = await runAiGeneration(downloadId, { unit, text, topic }, {
      // The PostgREST builder is awaitable at runtime; the narrow AiDatabase
      // shape keeps the orchestration testable with a plain mock.
      db: supabase as unknown as AiDatabase,
      userId,
    });
    return Response.json({
      output: outcome.text,
      provider: outcome.provider,
      cached: outcome.cached,
      unit,
      wordCount: countWords(text),
      label: AI_UNIT_LABELS[unit],
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    // Budget-cap fallback: the reservation is released so no charge or budget
    // is stranded, and the tool switches to its free deterministic version.
    if (caught instanceof AiBudgetError && supabase && downloadId) {
      try { await supabase.rpc('release_provider_unit_usage', { p_download_id: downloadId, p_user_id: userId }); } catch { /* keep the fallback response */ }
      try { await supabase.rpc('release_download', { p_download_id: downloadId, p_user_id: userId }); } catch { /* the retry path reconciles */ }
      return Response.json({ fallback: 'budget', output: null, message: 'The monthly AI budget is used up, so the free deterministic version ran instead.' }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (caught instanceof AiLockedError) return apiErrorResponse(new ApiError(caught.message, 409));
    if (caught instanceof AiRateLimitError) return apiErrorResponse(new ApiError(caught.message, 429));
    if (caught instanceof AiInputError) return apiErrorResponse(new ApiError(caught.message, 400));
    if (supabase && downloadId && userId) {
      // Mirror the Translate flow: release the provider claim and the download
      // so a failed provider call never strands a paid reservation.
      try { await supabase.rpc('release_provider_unit_usage', { p_download_id: downloadId, p_user_id: userId }); } catch { /* preserve original error */ }
      try { await supabase.rpc('release_download', { p_download_id: downloadId, p_user_id: userId }); } catch { /* preserve original error */ }
    }
    return apiErrorResponse(caught);
  }
}
