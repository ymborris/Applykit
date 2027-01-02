'use client';

import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { EMAIL_ALREADY_REGISTERED_MESSAGE, getAuthErrorMessage, getSignupMessage } from '@/lib/auth-feedback';
import { getSupabaseBrowserClient } from '@/lib/supabase-client';

function errorMessage(caught: unknown) {
  if (caught instanceof Error) return getAuthErrorMessage(caught);
  return 'The authentication request could not be completed.';
}

export function SupabaseAuth({ redirectPath = '/account' }: { redirectPath?: string }) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [checked, setChecked] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session && redirectPath !== '/account' && window.location.pathname === '/account') {
      window.location.assign(redirectPath);
    }
  }, [session, redirectPath]);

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
    try {
      const { error: authError } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) setError(getAuthErrorMessage(authError));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function signUp() {
    if (!client) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const { data, error: authError } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: `${window.location.origin}${redirectPath}` },
      });
      if (authError) setError(getAuthErrorMessage(authError));
      else setMessage(getSignupMessage(Boolean(data.session), data.user?.identities));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    if (!client) return;
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const { error: authError } = await client.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}${redirectPath}` },
      });
      if (authError) setError(getAuthErrorMessage(authError));
      else setMessage('Confirmation resend requested. If your account is still pending, check your inbox and spam folder. Already-confirmed accounts do not receive another signup confirmation.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function sendMagicLink() {
    if (!client) return;
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const { error: authError } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}${redirectPath}`,
          shouldCreateUser: true,
        },
      });
      if (authError) setError(getAuthErrorMessage(authError));
      else setMessage('Check your email for a secure sign-in link. It can also create your account if needed.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const { error: authError } = await client.auth.signOut();
      if (authError) setError(authError.message);
      else setMessage('Signed out.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!checked) return <div className="notice">Checking account configuration…</div>;
  if (!client) return <div className="notice notice-primary"><strong>Local mode</strong><p className="small">Supabase auth is not configured. Browser-local tools still work; no account data is sent anywhere. Add the publishable Supabase environment variables to enable accounts.</p></div>;
  if (session) return <div><div className="notice notice-success"><strong>Signed in</strong><p className="small">{session.user.email ?? 'Your ApplyKit account is connected.'}</p></div><button className="button button-secondary button-small" type="button" onClick={signOut} disabled={busy}>Sign out</button></div>;

  const existingEmail = message === EMAIL_ALREADY_REGISTERED_MESSAGE;

  return (
    <div>
      <div className="form-row">
        <div className="field"><label htmlFor="auth-email">Email</label><input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
        <div className="field"><label htmlFor="auth-password">Password</label><input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
      </div>
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      {message ? <div className={`notice ${existingEmail ? 'notice-warning' : 'notice-success'}`} role={existingEmail ? 'alert' : 'status'}>{message}</div> : null}
      <div className="form-actions">
        <button className="button button-primary" type="button" onClick={signIn} disabled={busy || !email.trim() || password.length < 6}>Sign in</button>
        <button className="button button-secondary" type="button" onClick={signUp} disabled={busy || !email.trim() || password.length < 6}>Create account</button>
      </div>
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={sendMagicLink} disabled={busy || !email.trim()}>Email me a sign-in link</button>
        <button className="button button-secondary" type="button" onClick={resendConfirmation} disabled={busy || !email.trim()}>Resend confirmation email</button>
      </div>
      <p className="small muted">Create an account with your email and password, or request a passwordless link. Email confirmation may be required. Creating an account again for an already confirmed email does not send another verification link; sign in instead.</p>
    </div>
  );
}
