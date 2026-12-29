import { getServerSupabase } from '@/lib/server-supabase';
import type { AiProviderEvent } from '@/lib/server/ai-providers';

/** Persist safe provider health metadata without storing prompts or documents. */
export async function recordAiProviderEvent(event: AiProviderEvent): Promise<void> {
  try {
    const { error } = await getServerSupabase().from('ai_provider_events').insert({
      provider: event.provider,
      event_type: event.eventType,
      message: event.message.slice(0, 500),
      metadata: event.metadata ?? {},
    });
    if (error) console.error('AI provider event logging failed.');
  } catch {
    // The suggestion response must still work if the optional event table has
    // not been migrated yet. The admin panel shows that state explicitly.
    console.error('AI provider event logging is unavailable.');
  }
}
