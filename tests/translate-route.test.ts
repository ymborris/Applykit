import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  translate: vi.fn(),
}));

vi.mock('@/lib/server-supabase', () => ({
  getRequestUser: mocks.getUser,
  getServerSupabase: () => ({ from: mocks.from, rpc: mocks.rpc }),
}));
vi.mock('@/lib/server/translation-providers', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/server/translation-providers')>(),
  translateWithProvider: mocks.translate,
}));

import { POST } from '@/app/api/translate/route';
import { translateSourceRevisionHash } from '@/lib/server/translate-api';

const user = { id: '11111111-1111-4111-8111-111111111111' };
const downloadId = '22222222-2222-4222-8222-222222222222';

function request(body: unknown) {
  return new Request('http://local/api/translate', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.getUser.mockReset().mockResolvedValue(user);
  mocks.from.mockReset();
  mocks.rpc.mockReset();
  mocks.translate.mockReset();
});

describe('paid Translate provider route binding', () => {
  it('rejects a changed source revision before reservation lookup or provider generation', async () => {
    const original = {
      text: 'Hullo 😀', targetLanguage: 'fr', outputMode: 'translated' as const,
      glossary: [], doNotTranslate: [],
    };
    const revision = translateSourceRevisionHash(original);
    const response = await POST(request({
      ...original,
      text: 'Hello 😀', // same Unicode length, but a different source revision
      downloadId,
      revision,
    }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: expect.stringContaining('source revision') });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.translate).not.toHaveBeenCalled();
  });
});
