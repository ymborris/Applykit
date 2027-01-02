'use client';

import { useState } from 'react';

const TOPICS = [
  'General question',
  'Account or sign-in problem',
  'Payments, credits, or passes',
  'Bug report',
  'Feature suggestion',
  'Privacy or data request',
] as const;

export function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setDone('');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, topic, message }),
      });
      const data = await response.json().catch(() => null) as { ok?: boolean; delivered?: boolean } | null;
      if (!response.ok || !data?.ok) {
        const bodyError = data && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
        throw new Error(bodyError || 'The message could not be sent right now. Please email us instead.');
      }
      setDone(data.delivered
        ? 'Message sent — we usually reply within two business days.'
        : 'Message received and stored. Email delivery is not configured on this deployment right now, so if it is urgent, please also email support@ymlux.shop.');
      setMessage('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The message could not be sent right now.');
    } finally { setBusy(false); }
  }

  return <form className="card" onSubmit={submit}>
    <div className="form-row">
      <div className="field"><label htmlFor="contact-name">Your name</label><input id="contact-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} /></div>
      <div className="field"><label htmlFor="contact-email">Your email</label><input id="contact-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={200} /></div>
    </div>
    <div className="field"><label htmlFor="contact-topic">Topic</label>
      <select id="contact-topic" value={topic} onChange={(event) => setTopic(event.target.value)}>
        {TOPICS.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
    </div>
    <div className="field"><label htmlFor="contact-message">Message</label><textarea id="contact-message" rows={7} value={message} onChange={(event) => setMessage(event.target.value)} required maxLength={4000} placeholder="Tell us what you need help with. Include order IDs or tool names if relevant." /></div>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {done ? <div className="notice notice-success" role="status">{done}</div> : null}
    <div className="form-actions"><button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button></div>
    <p className="small muted">Prefer email? Write to <a href="mailto:support@ymlux.shop">support@ymlux.shop</a> and we will reply from the same address.</p>
  </form>;
}
