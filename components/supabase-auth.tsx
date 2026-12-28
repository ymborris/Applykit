'use client';

import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from '@/lib/supabase-client';

export function SupabaseAuth() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [checked, setChecked] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    setClient(supabase);
    if (!supabase) {
      setChecked(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecked(true);
    }).catch(() => setChecked(true));
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  async function signIn() {
    if (!client) return;
    setBusy(true); setError(''); setMessage('');
    const { error: authError } = await client.auth.signInWithPassword({ email, password });
    if (authError) setError(authError.message);
    setBusy(false);
  }

  async function signUp() {
    if (!client) return;
    setBusy(true); setError(''); setMessage('');
    const { data, error: authError } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/account` },
    });
    if (authError) setError(authError.message);
    else if (data.session) setMessage('Account created and signed in.');
    else setMessage('Check your email to confirm your account, if confirmation is enabled.');
    setBusy(false);
  }

  async function sendMagicLink() {
    if (!client) return;
    if (!email) {
      setError('Enter your email address first.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    const { error: authError } = await client.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/account`,
        shouldCreateUser: true,
      },
    });
    if (authError) setError(authError.message);
    else setMessage('Check your email for a secure sign-in link. It can also create your account if needed.');
    setBusy(false);
  }

  async function signOut() {
    if (!client) return;
    await client.auth.signOut();
    setMessage('Signed out.');
  }

  if (!checked) return <div className="notice">Checking account configuration…</div>;
  if (!client) return <div className="notice notice-primary"><strong>Local mode</strong><p className="small">Supabase auth is not configured. Browser-local tools still work; no account data is sent anywhere. Add the publishable Supabase environment variables to enable auth.</p></div>;
  if (session) return <div className="notice notice-success"><strong>Signed in</strong><p className="small">{session.user.email}</p><button className="button button-secondary button-small" type="button" onClick={signOut}>Sign out</button></div>;

  return (
    <div>
      <div className="form-row">
        <div className="field"><label htmlFor="auth-email">Email</label><input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
        <div className="field"><label htmlFor="auth-password">Password</label><input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
      </div>
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      {message ? <div className="notice notice-success">{message}</div> : null}
      <div className="form-actions">
        <button className="button button-primary" type="button" onClick={signIn} disabled={busy || !email || password.length < 6}>Sign in</button>
        <button className="button button-secondary" type="button" onClick={signUp} disabled={busy || !email || password.length < 6}>Create account</button>
        <button className="button button-secondary" type="button" onClick={sendMagicLink} disabled={busy || !email}>Email sign-in link</button>
      </div>
      <p className="small muted">Use a password of at least 6 characters, or request a passwordless email link. Supabase may require email confirmation.</p>
    </div>
  );
}
