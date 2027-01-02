import { describe, expect, it, vi } from 'vitest';
import { aiProviderKeyStatus } from '@/lib/server/ai-provider-status';

const ownerUserId = '650a3918-7068-46ea-83ca-419429ce6b57';

vi.mock('@/lib/server-supabase', () => ({
  getRequestUser: vi.fn(async () => ({ id: ownerUserId, email: 'owner@example.com' })),
  getServerSupabase: vi.fn(() => ({ rpc: vi.fn() })),
}));

vi.mock('@/lib/server/owner-access', () => ({
  isOwnerUser: vi.fn(async (_client: unknown, userId: string) => userId === ownerUserId),
}));

describe('AI provider key status (presence only)', () => {
  it('reports booleans from env presence and never exposes values', () => {
    const report = aiProviderKeyStatus({
      OPENAI_API_KEY: '  sk-secret-value  ',
      GEMINI_API_KEY: '   ',
      GOOGLE_TRANSLATE_API_KEY: 'gkey',
      SERPER_API_KEY: undefined,
    });
    const all = [...report.text, ...report.translate, ...report.search];
    expect(all.every((provider) => typeof provider.configured === 'boolean')).toBe(true);
    const openai = report.text.find((provider) => provider.name === 'openai');
    const gemini = report.text.find((provider) => provider.name === 'gemini');
    const google = report.translate.find((provider) => provider.name === 'google-translate');
    const microsoft = report.translate.find((provider) => provider.name === 'microsoft-translate');
    const serper = report.search.find((provider) => provider.name === 'serper');
    expect(openai?.configured).toBe(true);
    // Whitespace-only counts as not configured.
    expect(gemini?.configured).toBe(false);
    expect(google?.configured).toBe(true);
    expect(microsoft?.configured).toBe(false);
    expect(serper?.configured).toBe(false);
    expect(JSON.stringify(report)).not.toContain('sk-secret-value');
    expect(JSON.stringify(report)).not.toContain('gkey');
  });

  it('is owner-gated at the route and returns the status shape', async () => {
    const { GET } = await import('@/app/api/ai/provider-status/route');
    const response = await GET(new Request('https://applykit.test/api/ai/provider-status'));
    expect(response.status).toBe(200);
    const body = await response.json() as { text: Array<{ name: string; configured: boolean }> };
    expect(body.text.map((provider) => provider.name)).toEqual(['openai', 'gemini', 'grok']);
    expect(body.text.every((provider) => typeof provider.configured === 'boolean')).toBe(true);
  });

  it('refuses non-owner users with 403 and no key information', async () => {
    const { GET } = await import('@/app/api/ai/provider-status/route');
    const ownerAccess = await import('@/lib/server/owner-access');
    vi.mocked(ownerAccess.isOwnerUser).mockResolvedValueOnce(false);
    const response = await GET(new Request('https://applykit.test/api/ai/provider-status'));
    expect(response.status).toBe(403);
    const body = await response.json() as { error: string };
    expect(body.error).toContain('Owner');
    expect(JSON.stringify(body)).not.toContain('configured');
  });
});
