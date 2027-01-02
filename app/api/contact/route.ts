import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getEmailProvider } from '@/lib/server/email-providers';
import { getServerSupabase } from '@/lib/server-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOPICS = new Set(['General question', 'Account or sign-in problem', 'Payments, credits, or passes', 'Bug report', 'Feature suggestion', 'Privacy or data request']);

/**
 * Public contact endpoint. Messages are stored in contact_messages (audit and
 * reliability), and emailed to the support address when an email provider is
 * configured. Delivery is never faked: the response states honestly whether
 * the email was sent or only stored.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const email = typeof body?.email === 'string' ? body.email.trim().slice(0, 200) : '';
    const topic = typeof body?.topic === 'string' && TOPICS.has(body.topic) ? body.topic : 'General question';
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 4000) : '';
    if (!name) throw new ApiError('Your name is required.', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError('A valid email address is required so we can reply.', 400);
    if (message.length < 5) throw new ApiError('Please write a short message.', 400);

    const supabase = getServerSupabase();
    const inserted = await supabase.from('contact_messages').insert({ name, email, topic, message }).select('id').single();
    if (inserted.error) throw new Error(inserted.error.message);

    let delivered = false;
    try {
      const provider = getEmailProvider();
      const result = await provider.send({
        to: ['support@ymlux.shop'],
        subject: `[ApplyKit contact] ${topic}`,
        text: `From: ${name} <${email}>\nTopic: ${topic}\n\n${message}`,
      });
      delivered = Boolean(result?.id);
      if (delivered) await supabase.from('contact_messages').update({ emailed_at: new Date().toISOString() }).eq('id', inserted.data.id);
    } catch {
      delivered = false;
    }
    return Response.json({ ok: true, delivered }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
