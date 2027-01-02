import { getServerSupabase } from '@/lib/server-supabase';
import { unicodeLength } from '@/lib/translate-text';
import { translateWithProvider } from '@/lib/server/translation-providers';
import {
  assertTranslateActive,
  optionalRequestUser,
  parseTranslateInput,
  requestIpHash,
  translateResponseError,
} from '@/lib/server/translate-api';

export async function POST(request: Request) {
  let usageId: string | null = null;
  let userId: string | null = null;
  let ipHash = '';
  let supabase: ReturnType<typeof getServerSupabase> | null = null;
  try {
    supabase = getServerSupabase();
    const input = parseTranslateInput(await request.json().catch(() => null));
    const user = await optionalRequestUser(request);
    userId = user?.id ?? null;
    ipHash = requestIpHash(request);
    if (input.outputMode === 'bilingual') {
      return Response.json({ error: 'Bilingual output requires paid authorization; request translated-only for the free allowance.' }, { status: 400 });
    }
    await assertTranslateActive(supabase);
    const { data, error } = await supabase.rpc('claim_translate_free', {
      p_user_id: userId,
      p_ip_hash: ipHash,
      p_characters: unicodeLength(input.text),
    });
    if (error) throw error;
    if (typeof data !== 'string' || !data) throw new Error('Free translation usage could not be claimed.');
    usageId = data;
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
      free: true,
      characters: unicodeLength(input.text),
      usageId,
    });
  } catch (caught) {
    if (usageId && supabase) {
      try {
        await supabase.rpc('release_translate_free', { p_usage_id: usageId, p_user_id: userId, p_ip_hash: ipHash });
      } catch { /* Preserve the original provider/validation error. */ }
    }
    return translateResponseError(caught);
  }
}
