import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { uuidPattern } from '@/lib/server/payment-workflow';
import { generateAiText } from '@/lib/server/ai-providers';
import { translateBatchFingerprint } from '@/lib/server/translate-batch';
import {
  buildTranslationPrompt,
  parseTranslatedPages,
  validateTargetLanguage,
  validateTranslationPages,
} from '@/lib/translate-pdf';

type TranslateBatchClaim = {
  batchId?: string;
  usageId?: string;
  cached?: boolean;
  pages?: unknown;
};

async function releaseUsage(supabase: ReturnType<typeof getServerSupabase>, downloadId: string, userId: string) {
  try { await supabase.rpc('release_provider_unit_usage', { p_download_id: downloadId, p_user_id: userId }); }
  catch { /* The shared export cleanup remains the source of truth for credits. */ }
}

function providerError(message: string): ApiError {
  if (/budget/i.test(message)) return new ApiError('The monthly provider budget has been reached. No translated document was created.', 409);
  if (/locked|inactive|tariff|layout sample/i.test(message)) return new ApiError('Translate is locked pending its approved cost/layout spike.', 409);
  if (/translate batch|overlapping|batches overlap|already in progress/i.test(message)) return new ApiError(message, 409);
  return new ApiError('The Translate reservation could not be claimed. No provider request was made.', 409);
}

export async function POST(request: Request) {
  let claimed = false;
  let supabase: ReturnType<typeof getServerSupabase> | null = null;
  let downloadId = '';
  let userId = '';
  try {
    const user = await getRequestUser(request);
    supabase = getServerSupabase();
    userId = user.id;
    const body = await request.json().catch(() => null) as {
      downloadId?: string; inputCount?: number; startPage?: number; pages?: unknown; targetLanguage?: string;
    } | null;
    if (!body) throw new ApiError('Send a Translate request.', 400);
    downloadId = typeof body.downloadId === 'string' ? body.downloadId.trim() : '';
    if (!uuidPattern.test(downloadId)) throw new ApiError('A valid reserved download ID is required.', 400);
    const inputCount = body.inputCount;
    if (!Number.isSafeInteger(inputCount) || (inputCount as number) < 1) throw new ApiError('The total source page count is required.', 400);
    const totalPages = inputCount as number;
    const requestedStartPage = body.startPage === undefined ? 1 : body.startPage;
    if (!Number.isSafeInteger(requestedStartPage) || (requestedStartPage as number) < 1 || (requestedStartPage as number) > totalPages) {
      throw new ApiError('Invalid source page batch.', 400);
    }
    const startPage = requestedStartPage as number;
    let pages: string[];
    let targetLanguage: string;
    try {
      pages = validateTranslationPages(body.pages);
      targetLanguage = validateTargetLanguage(body.targetLanguage);
    } catch (caught) {
      throw new ApiError(caught instanceof Error ? caught.message : 'Invalid Translate input.', 400);
    }
    if (startPage + pages.length - 1 > totalPages) throw new ApiError('The page batch exceeds the source document.', 400);

    const { data: download, error: downloadError } = await supabase
      .from('downloads')
      .select('id,user_id,tool,status,page_count,input_kind')
      .eq('id', downloadId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (downloadError) throw downloadError;
    if (!download || download.tool !== 'translate-pdf' || download.status !== 'reserved'
      || download.page_count !== totalPages || download.input_kind !== 'pages') {
      throw new ApiError('The Translate download reservation is missing or changed.', 409);
    }

    // The hash binds a retry to the exact source batch and target language. The
    // database stores only this hash and translated output, never source text.
    const contentHash = translateBatchFingerprint({ startPage, pages, targetLanguage, inputCount: totalPages });
    const { data: claim, error: claimError } = await supabase.rpc('claim_translate_batch', {
      p_user_id: user.id,
      p_download_id: downloadId,
      p_start_page: startPage,
      p_page_count: pages.length,
      p_input_count: totalPages,
      p_content_hash: contentHash,
    });
    if (claimError) throw providerError(claimError.message);
    const claimRecord = claim as TranslateBatchClaim | null;
    if (!claimRecord || typeof claimRecord.batchId !== 'string' || typeof claimRecord.usageId !== 'string') {
      throw new ApiError('The Translate batch reservation could not be created.', 409);
    }
    claimed = true;

    if (claimRecord.cached === true) {
      if (!Array.isArray(claimRecord.pages) || claimRecord.pages.length !== pages.length
        || claimRecord.pages.some((page) => typeof page !== 'string')) {
        throw new ApiError('The cached Translate batch is invalid. Start a new export.', 409);
      }
      return Response.json({
        pages: claimRecord.pages as string[], startPage, inputCount: totalPages,
        provider: 'cache', fallback: false, cached: true,
      });
    }

    let translatedPages: string[];
    let provider: string;
    let fallback = false;
    let costUsd: number | null = null;
    try {
      const result = await generateAiText(buildTranslationPrompt(pages, startPage, targetLanguage), {
        maxTokens: 8000,
        temperature: 0.2,
        timeoutMs: 60_000,
      });
      translatedPages = parseTranslatedPages(result.text, pages.length);
      provider = result.provider;
      fallback = result.fallback;
      costUsd = typeof result.usage?.costUsd === 'number' && Number.isFinite(result.usage.costUsd) && result.usage.costUsd >= 0
        ? result.usage.costUsd
        : null;
    } catch (caught) {
      if (claimed && supabase) await releaseUsage(supabase, downloadId, user.id);
      claimed = false;
      const message = caught instanceof Error ? caught.message : 'The translation provider is unavailable.';
      throw new ApiError(`Translate provider failed: ${message}`, 503);
    }
    if (costUsd !== null) {
      const { error: costError } = await supabase.rpc('record_provider_unit_cost', {
        p_download_id: downloadId, p_user_id: user.id, p_actual_cost_usd: costUsd,
      });
      if (costError) throw costError;
    }
    const { error: completeError } = await supabase.rpc('complete_translate_batch', {
      p_batch_id: claimRecord.batchId,
      p_user_id: user.id,
      p_translated_pages: translatedPages,
    });
    if (completeError) throw providerError(completeError.message);
    return Response.json({ pages: translatedPages, startPage, inputCount: totalPages, provider, fallback, cached: false });
  } catch (caught) {
    // The shared paid-export hook releases the credit reservation on failure.
    // Release only the provider usage claim here; never store source text.
    if (claimed && downloadId && userId && supabase) await releaseUsage(supabase, downloadId, userId);
    if (caught instanceof ApiError) return apiErrorResponse(caught);
    return apiErrorResponse(caught);
  }
}
