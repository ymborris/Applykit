import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api-error';

/**
 * Canonical server Supabase environment names (one naming scheme everywhere:
 * Cloudflare staging, Netlify, and local development).
 *
 * - URL: `SUPABASE_URL` — a plain runtime variable, so it is read at runtime
 *   on every platform (never build-time inlined like `NEXT_PUBLIC_*`).
 * - Key: `SUPABASE_SERVICE_ROLE_KEY` — server-only secret. The service role
 *   is REQUIRED: it bypasses RLS and can read draft/inactive catalog rows.
 *   The server client NEVER falls back to the anon/publishable key.
 *
 * Legacy aliases are still accepted so existing founder-set deployments keep
 * working unchanged: `APPLYKIT_SUPABASE_URL`, `APPLYKIT_SERVICE_ROLE_KEY`,
 * and `NEXT_PUBLIC_SUPABASE_URL` (URL only). New setups should set only the
 * canonical names above.
 */
export const SERVER_SUPABASE_URL_ENV_NAMES = [
  'SUPABASE_URL',
  'APPLYKIT_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
] as const;

export const SERVER_SUPABASE_SERVICE_KEY_ENV_NAMES = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'APPLYKIT_SERVICE_ROLE_KEY',
] as const;

export const SERVER_SUPABASE_ENV_NAMES = [
  ...SERVER_SUPABASE_URL_ENV_NAMES,
  ...SERVER_SUPABASE_SERVICE_KEY_ENV_NAMES,
] as const;

export type ServerSupabaseEnvName = (typeof SERVER_SUPABASE_ENV_NAMES)[number];
export type ServerSupabaseEnv = Record<string, string | undefined>;

function firstPresent(
  env: ServerSupabaseEnv,
  names: readonly string[],
): { name: string; value: string } | null {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) return { name, value };
  }
  return null;
}

/** Resolve the server Supabase URL and service-role key from an env map. */
export function resolveServerSupabaseEnv(env: ServerSupabaseEnv = process.env) {
  const url = firstPresent(env, SERVER_SUPABASE_URL_ENV_NAMES);
  const serviceRoleKey = firstPresent(env, SERVER_SUPABASE_SERVICE_KEY_ENV_NAMES);
  return {
    url: url?.value ?? null,
    urlName: url?.name ?? null,
    serviceRoleKey: serviceRoleKey?.value ?? null,
    serviceKeyName: serviceRoleKey?.name ?? null,
  };
}

/** Present yes/no per server Supabase env NAME. Values are never exposed. */
export function serverSupabaseEnvStatus(
  env: ServerSupabaseEnv = process.env,
): Record<ServerSupabaseEnvName, boolean> {
  return Object.fromEntries(
    SERVER_SUPABASE_ENV_NAMES.map((name) => [name, Boolean(env[name]?.trim())]),
  ) as Record<ServerSupabaseEnvName, boolean>;
}

/** One-line sanitized status, e.g. `SUPABASE_URL=yes APPLYKIT_SUPABASE_URL=no ...`. */
export function formatServerSupabaseEnvStatus(env: ServerSupabaseEnv = process.env): string {
  const status = serverSupabaseEnvStatus(env);
  return SERVER_SUPABASE_ENV_NAMES.map((name) => `${name}=${status[name] ? 'yes' : 'no'}`).join(' ');
}

/**
 * Startup/config log: reports presence per NAME only, never values.
 * Safe to leave enabled — the line contains no URLs, keys, or secrets.
 */
export function logServerSupabaseEnvStatus(
  env: ServerSupabaseEnv = process.env,
  log: (message: string) => void = (message) => console.info(message),
): string {
  const line = `[applykit:config] server Supabase env: ${formatServerSupabaseEnvStatus(env)}`;
  log(line);
  return line;
}

/** Names-only description of what is missing (for errors and the /pricing banner). */
export function describeMissingServerSupabaseEnv(env: ServerSupabaseEnv = process.env): string[] {
  const resolved = resolveServerSupabaseEnv(env);
  const missing: string[] = [];
  if (!resolved.url) {
    missing.push(`SUPABASE_URL (or ${SERVER_SUPABASE_URL_ENV_NAMES.slice(1).join(' / ')})`);
  }
  if (!resolved.serviceRoleKey) {
    missing.push(
      `SUPABASE_SERVICE_ROLE_KEY (or ${SERVER_SUPABASE_SERVICE_KEY_ENV_NAMES.slice(1).join(' / ')})`,
    );
  }
  return missing;
}

let serverClient: SupabaseClient | null = null;
let configStatusLogged = false;

function logConfigStatusOnce() {
  if (configStatusLogged) return;
  configStatusLogged = true;
  logServerSupabaseEnvStatus();
}

export function getServerSupabase(): SupabaseClient {
  const { url, serviceRoleKey } = resolveServerSupabaseEnv();
  if (!url || !serviceRoleKey) {
    logConfigStatusOnce();
    const missing = describeMissingServerSupabaseEnv();
    throw new ApiError(
      `ApplyKit server Supabase is not configured. Missing: ${missing.join('; ')}.`,
      503,
    );
  }
  if (!serverClient) {
    logConfigStatusOnce();
    serverClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return serverClient;
}

export async function getRequestUser(request: Request): Promise<User> {
  const authorization = request.headers.get('authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) throw new ApiError('Sign in required.', 401);
  const { data, error } = await getServerSupabase().auth.getUser(token);
  if (error || !data.user) throw new ApiError('Your session could not be verified.', 401);
  return data.user;
}
