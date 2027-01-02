export type AiProviderKeyStatus = { name: string; configured: boolean };

export type AiProviderKeyReport = {
  text: AiProviderKeyStatus[];
  translate: AiProviderKeyStatus[];
  search: AiProviderKeyStatus[];
};

/** Env var names read by the server at runtime (names are not secrets; values never leave the server). */
const AI_TEXT_PROVIDER_ENV_KEYS = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  grok: 'GROK_API_KEY',
} as const;

const TRANSLATE_PROVIDER_ENV_KEYS = {
  'google-translate': 'GOOGLE_TRANSLATE_API_KEY',
  'microsoft-translate': 'MICROSOFT_TRANSLATE_API_KEY',
} as const;

const SEARCH_PROVIDER_ENV_KEYS = {
  serper: 'SERPER_API_KEY',
} as const;

/**
 * Presence-only status for the admin AI controls: reports whether each
 * provider key is configured in the deployment runtime. Never returns or
 * logs the key values themselves.
 */
export function aiProviderKeyStatus(env: Record<string, string | undefined> = process.env): AiProviderKeyReport {
  const status = (keys: Record<string, string>): AiProviderKeyStatus[] =>
    Object.entries(keys).map(([name, envKey]) => ({ name, configured: Boolean(env[envKey]?.trim()) }));
  return {
    text: status(AI_TEXT_PROVIDER_ENV_KEYS),
    translate: status(TRANSLATE_PROVIDER_ENV_KEYS),
    search: status(SEARCH_PROVIDER_ENV_KEYS),
  };
}
