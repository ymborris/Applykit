export type DownloadTool = 'passport-full' | 'pdf-ocr-docx' | 'pdf-word-pro';

export type DownloadAuthorization = {
  downloadId: string;
  status: 'reserved' | 'consumed' | 'released';
  authorizationType: 'credit' | 'entitlement';
  balance: number;
  entitlementId?: string | null;
};

export class DownloadAuthorizationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'DownloadAuthorizationError';
  }
}

async function request(
  accessToken: string,
  body: Record<string, string | null | undefined>,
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

export async function authorizeDownload(
  accessToken: string,
  input: { tool: DownloadTool; specSlug?: string | null; idempotencyKey: string },
): Promise<DownloadAuthorization> {
  const result = await request(accessToken, { action: 'authorize', ...input });
  return result as unknown as DownloadAuthorization;
}

export async function completeDownload(accessToken: string, downloadId: string) {
  return request(accessToken, { action: 'complete', downloadId });
}

export async function releaseDownload(accessToken: string, downloadId: string) {
  return request(accessToken, { action: 'release', downloadId });
}
