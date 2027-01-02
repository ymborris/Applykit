'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import type { AiField, AiMode } from '@/lib/ai-policy';

export function AiSuggestion({
  mode,
  field,
  profession,
  context,
  currentText,
  accessToken,
  authChecked,
  onApply,
  disabled = false,
}: {
  mode: AiMode;
  field: AiField;
  profession: string;
  context?: string;
  currentText?: string;
  accessToken?: string;
  authChecked: boolean;
  onApply: (text: string) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const [provider, setProvider] = useState('');
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    setSuggestion('');
    setError('');
  }, [field, mode]);

  async function requestSuggestion() {
    if (!accessToken) {
      setError('Sign in to use AI suggestions. Your profile has not been changed.');
      return;
    }
    setBusy(true);
    setError('');
    setSuggestion('');
    try {
      const response = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ mode, field, profession, context, currentText }),
      });
      const data = await response.json().catch(() => null) as { suggestion?: string; provider?: string; fallback?: boolean; error?: string } | null;
      if (!response.ok || !data?.suggestion) throw new Error(data?.error || 'The AI suggestion could not be created.');
      setSuggestion(data.suggestion);
      setProvider(data.provider || 'AI');
      setFallback(Boolean(data.fallback));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The AI suggestion could not be created.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-suggestion">
      <button className="ai-suggestion-button" type="button" onClick={requestSuggestion} disabled={busy || disabled || !authChecked}>
        <Icon name="sparkles" /> {busy ? 'Thinking…' : 'Get AI suggestion'}
      </button>
      {authChecked && !accessToken ? <Link className="ai-signin" href="/account">Sign in for AI</Link> : null}
      {error ? <div className="notice notice-error ai-error" role="alert">{error}</div> : null}
      {suggestion ? (
        <div className="suggestion-panel" aria-live="polite">
          <div className="suggestion-heading"><strong>Review suggestion</strong><span>{provider}{fallback ? ' · fallback used' : ''}</span></div>
          <textarea aria-label="AI suggestion preview" rows={5} value={suggestion} onChange={(event) => setSuggestion(event.target.value)} />
          <p className="small">AI can make mistakes. Review and edit before applying; your original text is unchanged until you choose Apply.</p>
          <div className="form-actions">
            <button className="button button-primary button-small" type="button" onClick={() => { onApply(suggestion); setSuggestion(''); }}>Apply suggestion</button>
            <button className="button button-secondary button-small" type="button" onClick={() => setSuggestion('')}>Discard</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
