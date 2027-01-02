import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { unicodeLength } from '@/lib/translate-text';
import { translateWithProvider } from '@/lib/server/translation-providers';
import {
  assertTranslateActive,
  parseTranslateInput,
  requestIpHash,
  translateResponseError,
} from '@/lib/server/translate-api';

export async function POST(request: Request) {
  let usageId: string | null = null;
  let userId = '';
  let ipHash = '';
  let supabase: ReturnType<typeof getServerSupabase> | null = null;
  try {
    const user = await getRequestUser(request);
    userId = user.id;
    supabase = getServerSupabase();
    const input = parseTranslateInput(await request.json().catch(() => null));
    if (unicodeLength(input.text) > 10_000) {
      return Response.json({ error: 'Preview is limited to the first page or first 10,000-character block.' }, { status: 400 });
    }
    if (input.outputMode === 'bilingual') {
      return Response.json({ error: 'Preview is translated-only and has no download.' }, { status: 400 });
    }
    ipHash = requestIpHash(request);
    await assertTranslateActive(supabase);
    const { data, error } = await supabase.rpc('claim_translate_preview', { p_user_id: userId, p_ip_hash: ipHash });
    if (error) throw error;
    const claim = data as { usageId?: string; remaining?: number } | null;
    if (!claim?.usageId) throw new Error('Preview usage could not be claimed.');
    usageId = claim.usageId;
    const result = await translateWithProvider({
      text: input.text,
      targetLanguage: input.targetLanguage,
      outputMode: 'translated',
      glossary: input.glossary,
      doNotTranslate: input.doNotTranslate,
    });
    return Response.json({
      translatedText: result.text,
      provider: result.provider,
      remaining: claim.remaining ?? 0,
      preview: true,
      download: false,
    });
  } catch (caught) {
    if (usageId && supabase) {
      try { await supabase.rpc('release_translate_free', { p_usage_id: usageId, p_user_id: userId, p_ip_hash: ipHash }); }
      catch { /* Keep the original error. */ }
    }
    return translateResponseError(caught);
  }
}
