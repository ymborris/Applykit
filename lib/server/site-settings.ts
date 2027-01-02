import { getServerSupabase } from '@/lib/server-supabase';

/**
 * Founder-editable site settings (site_settings table, owner-only writes via
 * the update_site_setting RPC). Design values are part of the public page, so
 * reads are public; secrets never live here. Values are cached briefly so
 * every page render can afford a read without hammering the database.
 */
export const SITE_FONT_STACKS: Record<string, string> = {
  default: "",
  sans: "'Helvetica Neue', Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  system: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
};

export const SITE_SETTING_KEYS = [
  'theme_color',
  'font_family',
  'custom_css',
  'logo_url',
  'favicon_url',
  'promo_text',
  'discount_percent',
  'ai_prompt_overrides',
] as const;

export type SiteSettings = {
  themeColor: string;
  fontFamily: string;
  customCss: string;
  logoUrl: string;
  faviconUrl: string;
  promoText: string;
  discountPercent: number;
  aiPromptOverrides: Record<string, string>;
};

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

function safeColor(value: string | undefined): string {
  return value && HEX_PATTERN.test(value.trim()) ? value.trim() : '';
}

function safeFont(value: string | undefined): string {
  return value && value in SITE_FONT_STACKS ? value : 'default';
}

function safeDiscount(value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50 || parsed !== Math.floor(parsed)) return 0;
  return parsed;
}

type SettingsRow = { key: string; value: string };

export async function fetchSiteSettings(): Promise<SiteSettings> {
  const map = new Map<string, string>();
  try {
    const supabase = getServerSupabase();
    const { data, error } = await supabase.from('site_settings').select('key,value');
    if (!error && Array.isArray(data)) {
      for (const row of data as SettingsRow[]) map.set(row.key, String(row.value ?? ''));
    }
  } catch {
    // Missing table or unreachable database: fall back to built-in defaults.
  }
  let overrides: Record<string, string> = {};
  try {
    const parsed = JSON.parse(map.get('ai_prompt_overrides') || '{}') as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [unit, guidance] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof guidance === 'string' && guidance.trim()) overrides[unit] = guidance.trim().slice(0, 2000);
      }
    }
  } catch {
    overrides = {};
  }
  return {
    themeColor: safeColor(map.get('theme_color')),
    fontFamily: safeFont(map.get('font_family')),
    customCss: map.get('custom_css')?.slice(0, 20000) || '',
    logoUrl: /^(https:\/\/|\/)/.test(map.get('logo_url') || '') ? (map.get('logo_url') as string).slice(0, 500) : '',
    faviconUrl: /^https:\/\//.test(map.get('favicon_url') || '') ? (map.get('favicon_url') as string).slice(0, 500) : '',
    promoText: map.get('promo_text')?.slice(0, 300) || '',
    discountPercent: safeDiscount(map.get('discount_percent')),
    aiPromptOverrides: overrides,
  };
}

type CacheEntry = { at: number; value: SiteSettings };
let cache: CacheEntry | null = null;
const CACHE_MS = 45_000;

export async function getSiteSettings(): Promise<SiteSettings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = await fetchSiteSettings();
  cache = { at: Date.now(), value };
  return value;
}

/** Theme/font CSS injected at the top of <body>; defaults produce ''. */
export function siteThemeCss(settings: SiteSettings): string {
  const parts: string[] = [];
  if (settings.themeColor) {
    parts.push(`--primary:${settings.themeColor};`);
    parts.push(`--primary-dark:color-mix(in srgb, ${settings.themeColor} 82%, black);`);
    parts.push(`--primary-soft:color-mix(in srgb, ${settings.themeColor} 10%, white);`);
  }
  const stack = SITE_FONT_STACKS[settings.fontFamily];
  if (stack) parts.push(`--site-font:${stack};`);
  return parts.length ? `:root{${parts.join('')}}` : '';
}

export function siteBodyFontCss(settings: SiteSettings): string {
  const stack = SITE_FONT_STACKS[settings.fontFamily];
  return stack ? `body{font-family:${stack};}` : '';
}

/** Short module cache so per-request prompt overrides avoid a DB round trip. */
let promptOverrideCache: { at: number; value: Record<string, string> } | null = null;

export async function getAiPromptOverride(unit: string): Promise<string> {
  if (!promptOverrideCache || Date.now() - promptOverrideCache.at > CACHE_MS) {
    const settings = await fetchSiteSettings();
    promptOverrideCache = { at: Date.now(), value: settings.aiPromptOverrides };
  }
  return promptOverrideCache?.value[unit]?.slice(0, 2000) || '';
}
