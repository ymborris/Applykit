import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { ApiError } from '@/lib/api-error';
import { uuidPattern } from '@/lib/server/payment-workflow';
import { unicodeLength } from '@/lib/translate-text';
import { translateWithProvider } from '@/lib/server/translation-providers';
import {
  parseTranslateInput,
  translateContentHash,
  translateReservationHash,
  translateSourceRevisionHash,
  translateResponseError,
} from '@/lib/server/translate-api';

export async function POST(request: Request) {
  let supabase: ReturnType<typeof getServerSupabase> | null = null;
  let userId = '';
  let downloadId = '';
  let claimed = false;
  try {
    const user = await getRequestUser(request);
    userId = user.id;
    supabase = getServerSupabase();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const input = parseTranslateInput(body);
    downloadId = typeof body?.downloadId === 'string' ? body.downloadId.trim() : '';
    if (!uuidPattern.test(downloadId)) throw new Error('A valid reserved Translate download ID is required.');
    const revision = typeof body?.revision === 'string' ? body.revision : '';
    // The reservation stores a revision, not the source itself. Verify the
    // submitted text against that revision before looking up or claiming work;
    // otherwise a same-length source swap could reuse a paid reservation.
    if (translateSourceRevisionHash(input) !== revision) {
      throw new ApiError('The Translate reservation source revision does not match the submitted source text.', 409);
    }
    const characters = unicodeLength(input.text);
    const { data: download, error: downloadError } = await supabase.from('downloads')
      .select('id,user_id,tool,status,character_count,input_kind')
      .eq('id', downloadId).eq('user_id', userId).maybeSingle();
    if (downloadError) throw downloadError;
    if (!download || download.tool !== 'translate_block' || download.status !== 'reserved'
      || Number(download.character_count) !== characters || download.input_kind !== 'characters') {
      throw new Error('The Translate reservation is missing or changed.');
    }
    const reservationHash = translateReservationHash({
      revision,
      characterCount: characters,
      targetLanguage: input.targetLanguage,
      outputMode: input.outputMode,
      glossary: input.glossary,
      doNotTranslate: input.doNotTranslate,
    });
    const { data: binding, error: bindingError } = await supabase.from('translate_reservation_bindings')
      .select('request_hash').eq('download_id', downloadId).maybeSingle();
    if (bindingError) throw bindingError;
    if (!binding || binding.request_hash !== reservationHash) {
      throw new Error('The Translate reservation source revision is missing or changed.');
    }
    const contentHash = translateContentHash({
      downloadId,
      text: input.text,
      targetLanguage: input.targetLanguage,
      outputMode: input.outputMode,
      glossary: input.glossary,
      doNotTranslate: input.doNotTranslate,
    });
    const { data: claimData, error: claimError } = await supabase.rpc('claim_translate_block_job', {
      p_user_id: userId,
      p_download_id: downloadId,
      p_content_hash: contentHash,
      p_character_count: characters,
    });
    if (claimError) throw claimError;
    const claim = claimData as { jobId?: string; cached?: boolean; translatedText?: string } | null;
    if (!claim?.jobId) throw new Error('The Translate provider job could not be claimed.');
    if (claim.cached) {
      if (typeof claim.translatedText !== 'string' || !claim.translatedText.trim()) throw new Error('The cached Translate result is invalid.');
      return Response.json({ translatedText: claim.translatedText, provider: 'cache', cached: true, downloadId });
    }
    claimed = true;
    const result = await translateWithProvider({
      text: input.text,
      targetLanguage: input.targetLanguage,
      outputMode: input.outputMode,
      glossary: input.glossary,
      doNotTranslate: input.doNotTranslate,
    });
    const { error: completeError } = await supabase.rpc('complete_translate_block_job', {
      p_job_id: claim.jobId,
      p_user_id: userId,
      p_translated_text: result.text,
      p_actual_cost_usd: result.measuredCostUsd,
    });
    if (completeError) throw completeError;
    claimed = false;
    return Response.json({
      translatedText: result.text,
      provider: result.provider,
      cached: false,
      downloadId,
      characters,
      blocks: Math.ceil(characters / 10_000),
    });
  } catch (caught) {
    if (claimed && supabase) {
      try { await supabase.rpc('release_translate_block_job', { p_download_id: downloadId, p_user_id: userId }); }
      catch { /* Preserve the original error. */ }
      try { await supabase.rpc('release_download', { p_download_id: downloadId, p_user_id: userId }); }
      catch { /* The shared export retry path can reconcile a lost response. */ }
    }
    return translateResponseError(caught);
  }
}
