import type { PaidTool } from '@/src/lib/monetization';

export type DownloadTool = PaidTool;

export type DownloadAuthorization = {
  downloadId: string;
  status: 'reserved' | 'consumed' | 'released';
  /** A consumed Niche report retry reuses its existing unlock without charging again. */
  cached?: boolean;
  authorizationType: 'credit' | 'entitlement' | 'free';
  balance: number;
  /** Server-computed nominal cost; chargeCreditCost is the actual amount due. */
  creditCost: number;
  balanceAfter?: number | null;
  sufficient?: boolean;
  unitCount: number;
  pageCount?: number | null;
  wordCount?: number | null;
  characterCount?: number | null;
  blocks?: number;
  capFallback?: boolean;
  passType?: string | null;
  entitlementId?: string | null;
  /** A combined bundle has a parent ID and two child document IDs. */
  bundleId?: string;
  downloadIds?: string[];
  documentCount?: number;
  /** Actual amount due after Pass coverage; nominal creditCost remains 2 for a bundle. */
  chargeCreditCost?: number;
};

export type DownloadQuote = {
  tool: DownloadTool;
  label: string;
  authorizationType: 'credit' | 'entitlement' | 'free';
  /** Nominal cost before Pass coverage; chargeCreditCost is the actual amount due. */
  creditCost: number;
  balance: number;
  /** Null when the account cannot currently afford the credit charge. */
  balanceAfter: number | null;
  sufficient: boolean;
  unitCount: number;
  pageCount?: number | null;
  wordCount?: number | null;
  characterCount?: number | null;
  blocks?: number;
  capFallback?: boolean;
  passType?: string | null;
  entitlementId?: string | null;
  /** Actual amount due after Pass coverage; nominal creditCost is the pre-Pass total. */
  chargeCreditCost?: number;
  documentCount?: number;
  /** Per-document quotes make mixed Pass/credit coverage explicit. */
  documents?: DownloadQuote[];
};

export function isEmailAccessPass(passType?: string | null): boolean {
  return passType === 'email-access'
    || passType === 'email-access-unlimited'
    || Boolean(passType?.startsWith('email-access:'));
}

export class DownloadAuthorizationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'DownloadAuthorizationError';
  }
}

async function request(
  accessToken: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await fetch('/api/downloads', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new DownloadAuthorizationError(result.error ?? 'Download authorization failed.', response.status);
  return result;
}

export async function quoteDownload(
  accessToken: string,
  input: { tool: DownloadTool; specSlug?: string | null; unitCount?: number; pageCount?: number; wordCount?: number; characterCount?: number; targetLanguage?: string; outputMode?: 'translated' | 'bilingual'; glossary?: import('@/lib/translate-text').GlossaryInput[]; doNotTranslate?: string[]; revision?: string },
): Promise<DownloadQuote> {
  const result = await request(accessToken, { action: 'quote', ...input });
  return result as unknown as DownloadQuote;
}

export async function authorizeDownload(
  accessToken: string,
  input: { tool: DownloadTool; specSlug?: string | null; idempotencyKey: string; unitCount?: number; pageCount?: number; wordCount?: number; characterCount?: number; targetLanguage?: string; outputMode?: 'translated' | 'bilingual'; glossary?: import('@/lib/translate-text').GlossaryInput[]; doNotTranslate?: string[]; revision?: string },
): Promise<DownloadAuthorization> {
  const result = await request(accessToken, { action: 'authorize', ...input });
  return result as unknown as DownloadAuthorization;
}

export async function completeDownload(accessToken: string, downloadId: string, bundleId?: string) {
  return request(accessToken, { action: 'complete', downloadId, bundleId });
}

export async function releaseDownload(accessToken: string, downloadId: string, bundleId?: string) {
  return request(accessToken, { action: 'release', downloadId, bundleId });
}
