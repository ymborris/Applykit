import { randomUUID } from 'node:crypto';
import { ApiError } from '@/lib/api-error';

export type EmailMessage = {
  to: string[];
  subject: string;
  html?: string;
  text?: string;
};

export type EmailResult = { id: string };

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailResult>;
}

type FetchImplementation = typeof fetch;

export type EmailConfig = {
  provider: 'mock' | 'resend';
  allowSend: boolean;
  apiKey: string | null;
  from: string | null;
};

export function getEmailConfig(env: Record<string, string | undefined> = process.env): EmailConfig {
  const provider = (env.EMAIL_PROVIDER || 'mock').trim();
  if (provider !== 'mock' && provider !== 'resend') {
    throw new ApiError('EMAIL_PROVIDER must be mock or resend.', 400);
  }
  return {
    provider,
    allowSend: env.ALLOW_EMAIL_SEND === 'true',
    apiKey: env.RESEND_API_KEY?.trim() || null,
    from: env.EMAIL_FROM?.trim() || null,
  };
}

/** Test double: records messages in memory and never sends email. */
export class MockEmailProvider implements EmailProvider {
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<EmailResult> {
    this.messages.push({ ...message, to: [...message.to] });
    return { id: `mock_${randomUUID()}` };
  }
}

/** Resend REST adapter for server-side transactional email. Sending is opt-in. */
export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly config: EmailConfig,
    private readonly fetchImpl: FetchImplementation = fetch,
  ) {}

  async send(message: EmailMessage): Promise<EmailResult> {
    if (this.config.provider !== 'resend') {
      throw new ApiError('Resend provider is not selected.', 503);
    }
    if (!this.config.allowSend) {
      throw new ApiError('Real email sending is not enabled.', 503);
    }
    if (!this.config.apiKey || !this.config.from) {
      throw new ApiError('Resend is not configured.', 503);
    }
    const to = message.to.map((recipient) => recipient.trim());
    const subject = message.subject.trim();
    if (!to.length || to.some((recipient) => !recipient)) {
      throw new ApiError('At least one email recipient is required.', 400);
    }
    if (!subject) throw new ApiError('Email subject is required.', 400);
    if (!message.html && !message.text) throw new ApiError('Email HTML or text is required.', 400);

    const payload: Record<string, unknown> = {
      from: this.config.from,
      to,
      subject,
    };
    if (message.html) payload.html = message.html;
    if (message.text) payload.text = message.text;

    const response = await this.fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new ApiError('Resend could not send the email.', 502);
    let data: { id?: unknown };
    try {
      data = await response.json() as { id?: unknown };
    } catch {
      throw new ApiError('Resend returned an invalid response.', 502);
    }
    if (typeof data.id !== 'string' || !data.id) {
      throw new ApiError('Resend returned an invalid response.', 502);
    }
    return { id: data.id };
  }
}

export function getEmailProvider(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchImplementation = fetch,
): EmailProvider {
  const config = getEmailConfig(env);
  if (config.provider === 'mock') return new MockEmailProvider();
  return new ResendEmailProvider(config, fetchImpl);
}
