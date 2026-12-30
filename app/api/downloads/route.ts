import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { uuidPattern } from '@/lib/server/payment-workflow';
import { photoSpecBySlug, photoSpecCropEnabled } from '@/lib/photo-specs';
import { creditCostForOutput, paidOutputForTool } from '@/src/lib/monetization';
import { isProviderUnitKey } from '@/src/lib/v2-margins';
import { parseTranslateMetadata, translateReservationHash } from '@/lib/server/translate-api';

const keyPattern = /^[A-Za-z0-9:_-]{8,200}$/;

function blockInput(body: DownloadBody, output: { pricingMode: string; inputKind?: 'pages' | 'words' | 'characters' }) {
  if (body.pageCount != null && body.wordCount != null) throw new ApiError('Choose either a page count or a word count, not both.', 400);
  const pageCount = body.pageCount ?? null;
  const wordCount = body.wordCount ?? null;
  const characterCount = body.characterCount ?? null;
  if (output.inputKind === 'characters') {
    if (pageCount !== null || wordCount !== null) throw new ApiError('Translate is priced by Unicode characters, not pages or words.', 400);
  } else if (characterCount !== null) {
    throw new ApiError('A character count is only valid for Translate blocks.', 400);
  } else if (output.pricingMode === 'per_page_block') {
    if (output.inputKind === 'words' && pageCount !== null) throw new ApiError('This output is priced by words, not pages.', 400);
    if (output.inputKind !== 'words' && wordCount !== null) throw new ApiError('This output is priced by pages, not words.', 400);
  }
  return {
    pageCount,
    wordCount,
    characterCount,
    // Legacy RPCs use one integer internally for pages/words. Translate has a
    // dedicated character-count RPC and never reuses that ambiguous field.
    databaseCount: output.pricingMode === 'per_page_block' && output.inputKind !== 'characters' ? pageCount ?? wordCount : null,
  };
}

type DownloadBody = {
  action?: string;
  tool?: string;
  specSlug?: string;
  idempotencyKey?: string;
  downloadId?: string;
  bundleId?: string;
  unitCount?: number;
  pageCount?: number;
  wordCount?: number;
  characterCount?: number;
  revision?: string;
  targetLanguage?: string;
  outputMode?: string;
  glossary?: unknown;
  doNotTranslate?: unknown;
};

async function assertProviderOutputActive(supabase: ReturnType<typeof getServerSupabase>, tool: string) {
  if (!isProviderUnitKey(tool)) return;
  const rpc = tool === 'translate_block' ? 'assert_translate_block_active' : 'assert_provider_unit_active';
  const { error } = await supabase.rpc(rpc, { p_unit: tool });
  if (error) throw new ApiError('This provider output is locked until its measured-cost spike and budget are approved.', 409);
}

function databaseError(error: { message: string }): ApiError {
  const message = error.message;
  if (message.includes('insufficient credit balance')) {
    return new ApiError('You do not have enough credits for this export. Choose credits or an active in-scope pass.', 402);
  }
  if (message.includes('reference-only') || message.includes('verified editable') || message.includes('conflict')) {
    return new ApiError('This photo specification is reference-only or conflicted. Full passport export is not permitted.', 403);
  }
  if (message.includes('invalid unit count') || message.includes('invalid page or word block count') || message.includes('page or word count is only valid')) {
    return new ApiError(message, 400);
  }
  if (message.includes('not available') || message.includes('unsupported download tool')) return new ApiError(message, 409);
  if (message.includes('idempotency key belongs to another user')) return new ApiError('This download key belongs to another account.', 409);
  if (message.includes('idempotency key belongs to a different')) return new ApiError('This download key was already used for a different export.', 409);
  if (message.includes('already') || message.includes('cannot be released') || message.includes('not reserved')) {
    return new ApiError(message, 409);
  }
  return new ApiError('The download authorization could not be completed.', 409);
}

function translateRequestHash(body: DownloadBody, characterCount: number | null): string {
  return translateReservationHash({
    revision: typeof body.revision === 'string' ? body.revision : '',
    characterCount: characterCount ?? 0,
    ...parseTranslateMetadata(body),
  });
}

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await request.json().catch(() => ({})) as DownloadBody;
    const action = body.action?.trim() ?? '';
    const supabase = getServerSupabase();

    if (action === 'quote') {
      const tool = body.tool?.trim() ?? '';
      const output = paidOutputForTool(tool);
      if (!output) throw new ApiError('Unsupported paid output.', 400);
      if (!output.available) throw new ApiError('This paid output is not available yet.', 409);
      // Owner access removes the product charge, not provider safety gates.
      await assertProviderOutputActive(supabase, tool);
      if (tool === 'niche-report') {
        throw new ApiError('Use “Unlock all 3 Launch Reports” for the report quote and charge.', 409);
      }
      const specSlug = body.specSlug?.trim() || null;
      const unitCount = body.unitCount ?? 1;
      const { pageCount, wordCount, characterCount, databaseCount } = blockInput(body, output);
      if (specSlug && (specSlug.length > 200 || !/^[a-z0-9-]+$/.test(specSlug))) {
        throw new ApiError('Invalid photo specification.', 400);
      }
      if (output.requiresSpec) {
        const spec = specSlug ? photoSpecBySlug(specSlug) : undefined;
        if (!spec || !photoSpecCropEnabled(spec)) {
          throw new ApiError('This photo specification is reference-only or conflicted. Full passport export is not permitted.', 403);
        }
      } else if (specSlug) {
        throw new ApiError('A photo specification is only valid for passport downloads.', 400);
      }
      if ((output.pricingMode === 'per_page_block' && output.inputKind !== 'characters' && databaseCount === null)
        || (output.inputKind === 'characters' && characterCount === null)) {
        throw new ApiError('The actual page, word, or Unicode character count is required for upfront block pricing.', 400);
      }
      try {
        creditCostForOutput(tool, { unitCount, pageCount, wordCount, characterCount });
      } catch (caught) {
        throw new ApiError(caught instanceof Error ? caught.message : 'Invalid export units.', 400);
      }
      const requestHash = tool === 'translate_block' ? translateRequestHash(body, characterCount) : null;
      if (tool === 'application-bundle-export') {
        const { data, error } = await supabase.rpc('quote_application_bundle_v2', { p_user_id: user.id });
        if (error) throw databaseError(error);
        if (!data) throw new ApiError('The bundle quote could not be completed.', 409);
        return Response.json(data);
      }
      if (tool === 'translate_block') {
        const { data, error } = await supabase.rpc('reserve_translate_block_v3_bound', {
          p_user_id: user.id,
          p_character_count: characterCount,
          p_idempotency_key: null,
          p_quote: true,
          p_request_hash: requestHash,
        });
        if (error) throw databaseError(error);
        if (!data) throw new ApiError('The Translate quote could not be completed.', 409);
        return Response.json(data);
      }
      const { data, error } = await supabase.rpc('quote_download_v2', {
        p_user_id: user.id,
        p_tool: tool,
        p_spec_slug: specSlug,
        p_unit_count: unitCount,
        p_page_count: databaseCount,
      });
      if (error) throw databaseError(error);
      if (!data) throw new ApiError('The download quote could not be completed.', 409);
      return Response.json(data);
    }

    if (action === 'authorize') {
      const tool = body.tool?.trim() ?? '';
      const output = paidOutputForTool(tool);
      if (!output) throw new ApiError('Unsupported paid output.', 400);
      if (!output.available) throw new ApiError('This paid output is not available yet.', 409);
      // Owner access removes the product charge, not provider safety gates.
      await assertProviderOutputActive(supabase, tool);
      const specSlug = body.specSlug?.trim() || null;
      const idempotencyKey = body.idempotencyKey?.trim() ?? '';
      const unitCount = body.unitCount ?? 1;
      const { pageCount, wordCount, characterCount, databaseCount } = blockInput(body, output);
      if (specSlug && (specSlug.length > 200 || !/^[a-z0-9-]+$/.test(specSlug))) {
        throw new ApiError('Invalid photo specification.', 400);
      }
      if (output.requiresSpec) {
        const spec = specSlug ? photoSpecBySlug(specSlug) : undefined;
        if (!spec || !photoSpecCropEnabled(spec)) {
          throw new ApiError('This photo specification is reference-only or conflicted. Full passport export is not permitted.', 403);
        }
      } else if (specSlug) {
        throw new ApiError('A photo specification is only valid for passport downloads.', 400);
      }
      if (!keyPattern.test(idempotencyKey)
        || (tool === 'application-bundle-export' && idempotencyKey.length > 180)) {
        throw new ApiError('A valid idempotency key is required.', 400);
      }
      if (tool === 'niche-report') {
        // Niche reports have a second, database-backed unlock flow. Only allow
        // the generic retry path when this exact key already owns an unlocked
        // report; otherwise reject before reserve_download_v2 can charge.
        const { data: reportRow, error: reportError } = await supabase
          .from('niche_launch_reports')
          .select('id')
          .eq('user_id', user.id)
          .eq('idempotency_key', idempotencyKey)
          .maybeSingle();
        if (reportError) throw databaseError(reportError);
        if (!reportRow) {
          throw new ApiError('Use “Unlock all 3 Launch Reports” so the report and its single charge are created atomically.', 409);
        }
      }
      if ((output.pricingMode === 'per_page_block' && output.inputKind !== 'characters' && databaseCount === null)
        || (output.inputKind === 'characters' && characterCount === null)) {
        throw new ApiError('The actual page, word, or Unicode character count is required for upfront block pricing.', 400);
      }
      try {
        // Validate units on the server. The database independently computes and
        // enforces the charge; no browser-supplied credit total is trusted.
        creditCostForOutput(tool, { unitCount, pageCount, wordCount, characterCount });
      } catch (caught) {
        throw new ApiError(caught instanceof Error ? caught.message : 'Invalid export units.', 400);
      }
      const requestHash = tool === 'translate_block' ? translateRequestHash(body, characterCount) : null;

      if (tool === 'application-bundle-export') {
        const { data, error } = await supabase.rpc('reserve_application_bundle_v2', {
          p_user_id: user.id,
          p_idempotency_key: idempotencyKey,
        });
        if (error) throw databaseError(error);
        const result = data as Record<string, unknown> | null;
        if (!result || !['reserved', 'consumed'].includes(String(result.status))) {
          throw new ApiError('This bundle key has already been used or released.', 409);
        }
        return Response.json({ authorized: true, cached: result.status === 'consumed', ...result });
      }
      if (tool === 'translate_block') {
        const { data, error } = await supabase.rpc('reserve_translate_block_v3_bound', {
          p_user_id: user.id,
          p_character_count: characterCount,
          p_idempotency_key: idempotencyKey,
          p_quote: false,
          p_request_hash: requestHash,
        });
        if (error) throw databaseError(error);
        const translateResult = data as Record<string, unknown> | null;
        if (!translateResult || translateResult.status !== 'reserved') {
          throw new ApiError('This Translate reservation key has already been used or released.', 409);
        }
        return Response.json({ authorized: true, cached: false, ...translateResult });
      }
      const { data, error } = await supabase.rpc('reserve_download_v2', {
        p_user_id: user.id,
        p_tool: tool,
        p_spec_slug: specSlug,
        p_idempotency_key: idempotencyKey,
        p_unit_count: unitCount,
        p_page_count: databaseCount,
      });
      if (error) throw databaseError(error);
      const result = data as Record<string, unknown> | null;
      const cachedReport = tool === 'niche-report' && result?.status === 'consumed';
      if (!result || (result.status !== 'reserved' && !cachedReport)) {
        throw new ApiError('This download key has already been used or released.', 409);
      }
      return Response.json({ authorized: true, cached: cachedReport, ...result });
    }

    if (action === 'complete' || action === 'release') {
      const downloadId = body.downloadId?.trim() ?? '';
      const bundleId = body.bundleId?.trim() ?? '';
      if (bundleId) {
        if (!uuidPattern.test(bundleId)) throw new ApiError('A valid bundle ID is required.', 400);
        const { data, error } = action === 'complete'
          ? await supabase.rpc('complete_application_bundle', { p_bundle_id: bundleId, p_user_id: user.id })
          : await supabase.rpc('release_application_bundle', { p_bundle_id: bundleId, p_user_id: user.id });
        if (error) throw databaseError(error);
        if (action === 'complete' && data !== true) throw new ApiError('The bundle is not reserved for this account.', 409);
        return Response.json({ ok: true, action, result: data });
      }
      if (!uuidPattern.test(downloadId)) throw new ApiError('A valid download ID is required.', 400);
      // Read the tool before the status transition. Older migration chains do
      // not have provider usage tables or completion/release cleanup functions.
      const { data: reservation, error: reservationError } = await supabase
        .from('downloads')
        .select('tool')
        .eq('id', downloadId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (reservationError) throw reservationError;
      const isTranslateBlock = reservation?.tool === 'translate_block';
      const needsProviderCleanup = reservation && isProviderUnitKey(reservation.tool);
      if (action === 'release' && isTranslateBlock) {
        const { error: jobReleaseError } = await supabase.rpc('release_translate_block_job', {
          p_download_id: downloadId, p_user_id: user.id,
        });
        if (jobReleaseError) throw databaseError(jobReleaseError);
      }
      const { data, error } = action === 'complete'
        ? await supabase.rpc('complete_download', { p_download_id: downloadId, p_user_id: user.id })
        : await supabase.rpc('release_download', { p_download_id: downloadId, p_user_id: user.id });
      if (error) throw databaseError(error);
      if (action === 'complete' && data !== true) throw new ApiError('The download is not reserved for this account.', 409);
      // Legacy schemas do not have provider usage tables. Only provider-backed
      // tools need the additional cleanup; ordinary downloads must keep working
      // while the reviewed migration is pending.
      if (needsProviderCleanup && !isTranslateBlock) {
        const { error: providerError } = await supabase.rpc(
          action === 'complete' ? 'complete_provider_unit_usage' : 'release_provider_unit_usage',
          { p_download_id: downloadId, p_user_id: user.id },
        );
        if (providerError) throw databaseError(providerError);
      }
      return Response.json({ ok: true, action, result: data });
    }

    throw new ApiError('Unsupported download action.', 400);
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
