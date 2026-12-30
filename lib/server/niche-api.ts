import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { PlannerValidationError } from '@/lib/niche-planner';
import { NicheInputError } from '@/lib/server/niche-research';

export async function readNicheJson(request: Request): Promise<Record<string, unknown>> {
  let value: unknown;
  try { value = await request.json(); } catch { throw new ApiError('Send a valid JSON request.', 400); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('Send a JSON object.', 400);
  return value as Record<string, unknown>;
}

export function nicheApiError(caught: unknown) {
  if (caught instanceof NicheInputError || caught instanceof PlannerValidationError) {
    return Response.json({ error: caught.message }, { status: 400 });
  }
  if (caught instanceof ApiError) return apiErrorResponse(caught);
  const message = caught && typeof caught === 'object' && 'message' in caught ? String(caught.message) : '';
  if (message.includes('insufficient credit balance')) {
    return Response.json({ error: 'You do not have enough credits to unlock all three Launch Reports. Nothing was charged.' }, { status: 402 });
  }
  if (message.includes('rate limit')) return Response.json({ error: message }, { status: 429 });
  if (message.includes('custom niche request authorization')) {
    return Response.json({ error: 'Run the authenticated custom request before unlocking this editorial fallback. No credit was charged.' }, { status: 409 });
  }
  if (message.includes('locked') || message.includes('not found') || message.includes('not available')) {
    return Response.json({ error: 'This Launch Report is locked or is not available to your account.' }, { status: 409 });
  }
  if (message.includes('idempotency key')) {
    return Response.json({ error: message }, { status: 409 });
  }
  if (message.includes('invalid') || message.includes('required') || message.includes('must be')) {
    return Response.json({ error: message }, { status: 400 });
  }
  return Response.json({ error: 'The Launch Report request could not be completed. Please try again.' }, { status: 500 });
}
