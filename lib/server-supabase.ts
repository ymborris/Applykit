import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api-error';

let serverClient: SupabaseClient | null = null;

export function getServerSupabase(): SupabaseClient {
  const url = process.env.APPLYKIT_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.APPLYKIT_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new ApiError('ApplyKit server Supabase is not configured.', 503);
  }
  if (!serverClient) {
    serverClient = createClient(url, key, {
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
