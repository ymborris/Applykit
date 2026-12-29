import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { uuidPattern } from '@/lib/server/payment-workflow';

const tools = new Set(['passport-full', 'pdf-ocr-docx', 'pdf-word-pro']);
const keyPattern = /^[A-Za-z0-9:_-]{8,200}$/;

type DownloadBody = {
  action?: string;
  tool?: string;
  specSlug?: string;
  idempotencyKey?: string;
  downloadId?: string;
};

function databaseError(error: { message: string }): ApiError {
  if (error.message.includes('insufficient credit balance')) {
    return new ApiError('You do not have enough credits for this export. Choose a credit pack or an active pass.', 402);
  }
  if (error.message.includes('download idempotency key belongs to another user')) {
    return new ApiError('This download key belongs to another account.', 409);
  }
  if (error.message.includes('download idempotency key belongs to a different tool or specification')) {
    return new ApiError('This download key was already used for a different export.', 409);
  }
  if (error.message.includes('already') || error.message.includes('cannot be released')) {
    return new ApiError(error.message, 409);
  }
  return new ApiError('The download authorization could not be completed.', 409);
}

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await request.json().catch(() => ({})) as DownloadBody;
    const action = body.action?.trim() ?? '';
    const supabase = getServerSupabase();

    if (action === 'authorize') {
      const tool = body.tool?.trim() ?? '';
      const specSlug = body.specSlug?.trim() || null;
      const idempotencyKey = body.idempotencyKey?.trim() ?? '';
      if (!tools.has(tool)) throw new ApiError('Unsupported download tool.', 400);
      if (specSlug && (specSlug.length > 200 || !/^[a-z0-9-]+$/.test(specSlug))) {
        throw new ApiError('Invalid photo specification.', 400);
      }
      if (tool === 'passport-full' && !specSlug) {
        throw new ApiError('A verified photo specification is required.', 400);
      }
      if (tool !== 'passport-full' && specSlug) {
        throw new ApiError('A photo specification is only valid for passport downloads.', 400);
      }
      if (!keyPattern.test(idempotencyKey)) throw new ApiError('A valid idempotency key is required.', 400);
      // Credit cost is fixed by the server, never supplied by the browser.
      const { data, error } = await supabase.rpc('reserve_download', {
        p_user_id: user.id,
        p_tool: tool,
        p_spec_slug: specSlug,
        p_idempotency_key: idempotencyKey,
        p_credit_cost: 1,
      });
      if (error) throw databaseError(error);
      const result = data as Record<string, unknown> | null;
      if (!result || result.status !== 'reserved') {
        throw new ApiError('This download key has already been used or released.', 409);
      }
      return Response.json({ authorized: true, ...result });
    }

    if (action === 'complete' || action === 'release') {
      const downloadId = body.downloadId?.trim() ?? '';
      if (!uuidPattern.test(downloadId)) throw new ApiError('A valid download ID is required.', 400);
      const { data, error } = action === 'complete'
        ? await supabase.rpc('complete_download', { p_download_id: downloadId, p_user_id: user.id })
        : await supabase.rpc('release_download', { p_download_id: downloadId, p_user_id: user.id });
      if (error) throw databaseError(error);
      if (action === 'complete' && data !== true) throw new ApiError('The download is not reserved for this account.', 409);
      return Response.json({ ok: true, action, result: data });
    }

    throw new ApiError('Unsupported download action.', 400);
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
