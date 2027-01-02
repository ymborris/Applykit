import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { validateExperimentVariant, type ExperimentVariant } from '@/lib/seller-tools';

function variantsFrom(value: unknown): ExperimentVariant[] {
  if (!Array.isArray(value) || value.length > 100) throw new ApiError('Send up to 100 experiment variants.', 400);
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new ApiError('Invalid experiment variant.', 400);
    const variant = item as ExperimentVariant;
    try { validateExperimentVariant(variant); } catch (caught) { throw new ApiError(caught instanceof Error ? caught.message : 'Invalid experiment variant.', 400); }
    return {
      id: String(variant.id).slice(0, 100), name: String(variant.name).slice(0, 200), title: String(variant.title).slice(0, 500),
      price: variant.price, imageNote: String(variant.imageNote ?? '').slice(0, 1000), startedAt: variant.startedAt,
      endedAt: variant.endedAt ?? null, metrics: Object.fromEntries(Object.entries(variant.metrics ?? {}).map(([key, value]) => [key.slice(0, 50), Number(value)])),
    };
  });
}

export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const { data, error } = await getServerSupabase().from('seller_experiments').select('variants,updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return Response.json({ variants: data?.variants ?? [], updatedAt: data?.updated_at ?? null });
  } catch (caught) { return apiErrorResponse(caught); }
}

export async function PUT(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await request.json().catch(() => null) as { variants?: unknown } | null;
    const variants = variantsFrom(body?.variants);
    const { error } = await getServerSupabase().from('seller_experiments').upsert({ user_id: user.id, variants, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
    return Response.json({ ok: true, variants });
  } catch (caught) { return apiErrorResponse(caught); }
}
