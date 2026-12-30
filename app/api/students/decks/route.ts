import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import type { FlashcardDeck } from '@/lib/students';

function deckFrom(value: unknown): FlashcardDeck {
  if (!value || typeof value !== 'object') throw new ApiError('Send a valid deck.', 400);
  const input = value as Partial<FlashcardDeck>;
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200 || !Array.isArray(input.cards) || input.cards.length < 1 || input.cards.length > 1000) {
    throw new ApiError('A deck needs a name and between 1 and 1,000 cards.', 400);
  }
  const cards = input.cards.map((card, index) => {
    if (!card || typeof card.front !== 'string' || typeof card.back !== 'string' || !card.front.trim() || !card.back.trim() || card.front.length > 5000 || card.back.length > 5000) {
      throw new ApiError(`Card ${index + 1} is invalid.`, 400);
    }
    return { id: String(card.id || `${input.id || 'deck'}-${index + 1}`).slice(0, 150), front: card.front, back: card.back, box: Number.isInteger(card.box) ? Math.max(0, Math.min(6, card.box)) : 0, dueAt: typeof card.dueAt === 'string' ? card.dueAt : null };
  });
  return { id: String(input.id || crypto.randomUUID()).slice(0, 100), name: input.name.trim(), cards };
}

export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const { data, error } = await getServerSupabase().from('student_decks').select('deck,updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return Response.json({ deck: data?.deck ?? null, updatedAt: data?.updated_at ?? null });
  } catch (caught) { return apiErrorResponse(caught); }
}

export async function PUT(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await request.json().catch(() => null) as { deck?: unknown } | null;
    const deck = deckFrom(body?.deck);
    const { error } = await getServerSupabase().from('student_decks').upsert({ user_id: user.id, deck, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
    return Response.json({ ok: true, deck });
  } catch (caught) { return apiErrorResponse(caught); }
}
