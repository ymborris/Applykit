import { AiInputError, parseAiRequest } from '@/lib/ai-policy';
import { apiErrorResponse } from '@/lib/api-error';
import { recordAiProviderEvent } from '@/lib/server/ai-events';
import { AiUnavailableError, generateAiSuggestion } from '@/lib/server/ai-providers';
import { getRequestUser } from '@/lib/server-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    // AI keys are server-only and the endpoint is authenticated so a public
    // preview cannot be used to consume the founder's provider quotas.
    await getRequestUser(request);
  } catch (caught) {
    return apiErrorResponse(caught);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Send a valid JSON request.' }, { status: 400 });
  }

  try {
    const parsed = parseAiRequest(input);
    const result = await generateAiSuggestion(parsed, { onEvent: recordAiProviderEvent });
    return Response.json({ suggestion: result.text, provider: result.provider, fallback: result.fallback });
  } catch (caught) {
    if (caught instanceof AiInputError) return Response.json({ error: caught.message }, { status: 400 });
    if (caught instanceof AiUnavailableError) {
      return Response.json({
        error: 'No AI provider is available right now. Your text has not been changed. Please try again later or contact the administrator.',
      }, { status: 503 });
    }
    console.error('AI suggestion request failed.');
    return Response.json({ error: 'The AI suggestion could not be created. Your text has not been changed.' }, { status: 500 });
  }
}
