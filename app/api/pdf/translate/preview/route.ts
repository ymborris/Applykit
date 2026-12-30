import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await request.json().catch(() => null) as { page?: unknown } | null;
    if (!body || body.page !== 1) throw new ApiError('Only the page-one source preview is available.', 400);
    const { data: remaining, error } = await getServerSupabase().rpc('claim_pdf_translate_preview', { p_user_id: user.id });
    if (error) {
      if (error.message.includes('preview rate limit reached')) throw new ApiError('Page-one preview rate limit reached. Try again in an hour.', 429);
      if (error.message.includes('confirmed user required')) throw new ApiError('Confirm your email before using this preview.', 403);
      throw error;
    }
    return Response.json({ ok: true, remaining: Math.max(0, Number(remaining) || 0) });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
