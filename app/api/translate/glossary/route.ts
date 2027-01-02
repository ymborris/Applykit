import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { parseGlossaryInput, translateResponseError } from '@/lib/server/translate-api';

export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const { data, error } = await getServerSupabase().from('translate_glossaries')
      .select('terms,do_not_translate,updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return Response.json({ terms: data?.terms ?? [], doNotTranslate: data?.do_not_translate ?? [], updatedAt: data?.updated_at ?? null });
  } catch (caught) { return translateResponseError(caught); }
}

export async function PUT(request: Request) {
  try {
    const user = await getRequestUser(request);
    const input = parseGlossaryInput(await request.json().catch(() => null));
    const { error } = await getServerSupabase().rpc('save_translate_glossary', {
      p_user_id: user.id,
      p_terms: input.terms,
      p_do_not_translate: input.doNotTranslate,
    });
    if (error) throw error;
    return Response.json({ ok: true, terms: input.terms, doNotTranslate: input.doNotTranslate });
  } catch (caught) { return translateResponseError(caught); }
}
