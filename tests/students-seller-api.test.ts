import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), upsert: vi.fn() }));
vi.mock('@/lib/server-supabase', () => ({
  getRequestUser: mocks.getUser,
  getServerSupabase: () => ({ from: () => ({ upsert: mocks.upsert }) }),
}));

import { PUT as notesPut } from '@/app/api/students/notes/route';
import { PUT as decksPut } from '@/app/api/students/decks/route';
import { PUT as sellerPut } from '@/app/api/seller/experiments/route';

const user = { id: '11111111-1111-4111-8111-111111111111' };

function putRequest(body: unknown) {
  return new Request('http://local/api', {
    method: 'PUT',
    headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.getUser.mockReset();
  mocks.upsert.mockReset();
  mocks.getUser.mockResolvedValue(user);
  mocks.upsert.mockResolvedValue({ error: null });
});

describe('account-scoped Student and Seller persistence', () => {
  it('rejects a malformed planner before writing notes', async () => {
    const response = await notesPut(putRequest({
      notes: { notes: 'My notes', cues: '', summary: '' }, plan: {},
    }));
    expect(response.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('stores valid notes and decks under the verified request user', async () => {
    const notesResponse = await notesPut(putRequest({
      notes: { notes: 'My notes', cues: '', summary: '' }, plan: [],
    }));
    expect(notesResponse.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: user.id, plan: [] }), { onConflict: 'user_id' });

    mocks.upsert.mockClear();
    const deckResponse = await decksPut(putRequest({ deck: {
      id: 'deck-1', name: 'Biology', cards: [{ id: 'card-1', front: 'Cell', back: 'Basic unit', box: 0, dueAt: null }],
    } }));
    expect(deckResponse.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: user.id }), { onConflict: 'user_id' });
  });

  it('validates Seller variants and scopes their saved experiment to the user', async () => {
    const invalid = await sellerPut(putRequest({ variants: [{
      id: 'variant-1', name: 'A', title: 'Title', price: 10, imageNote: '',
      startedAt: '2026-12-01', endedAt: null, metrics: { views: -1 },
    }] }));
    expect(invalid.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();

    const valid = await sellerPut(putRequest({ variants: [] }));
    expect(valid.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: user.id, variants: [] }), { onConflict: 'user_id' });
  });
});
