'use client';

import { useState } from 'react';
import { PaidExportButton } from '@/components/paid-export-button';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import { countWords } from '@/lib/ai-shared';

/**
 * Shared paid AI generation button. It reuses the standard download
 * authorization flow (quote → confirm → reserve → run → complete), so charges,
 * pass coverage, owner access, idempotency, and releases behave exactly like
 * every other paid export. The provider call runs inside the reserved window.
 *
 * Public copy rules: plain "AI · 1 credit" wording, no spike jargon. Failures
 * are honest — a locked feature says so, a budget cap falls back to the free
 * deterministic version, and a missing provider key never produces fake text.
 */
export function AiGenerateButton({ unit, tool, text, topic, revision, documentName, label, busyLabel = 'Generating with AI…', onResult, onBudgetFallback, disabled }: {
  unit: string;
  tool: Parameters<typeof PaidExportButton>[0]['tool'];
  text: string;
  topic?: string;
  revision: string;
  documentName: string;
  label: string;
  busyLabel?: string;
  onResult: (output: string, meta: { provider: string; cached: boolean }) => void;
  /** Runs the free deterministic version when the monthly AI budget is hit. */
  onBudgetFallback?: () => void;
  disabled?: boolean;
}) {
  const { session } = useSupabaseSession();
  const [notice, setNotice] = useState('');
  const words = countWords(text);

  return <div>
    <PaidExportButton
      tool={tool}
      confirmBeforeCharge
      wordCount={words}
      revision={revision}
      documentName={documentName}
      label={label}
      busyLabel={busyLabel}
      disabled={disabled || !text.trim()}
      getOutput={async (authorization) => {
        const response = await fetch('/api/ai/generate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session!.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ downloadId: authorization.downloadId, unit, text, topic }),
        });
        const body = await response.json().catch(() => ({})) as { output?: string | null; error?: string; message?: string; provider?: string; cached?: boolean; fallback?: string };
        if (!response.ok) throw new Error(body.error ?? body.message ?? 'The AI generation could not be completed.');
        if (body.fallback === 'budget') {
          setNotice(body.message ?? 'The monthly AI budget is used up; the free deterministic version ran instead.');
          onBudgetFallback?.();
          throw new Error(body.message ?? 'The monthly AI budget is used up; the free deterministic version was shown instead and nothing was charged.');
        }
        if (typeof body.output !== 'string' || !body.output.trim()) {
          throw new Error('The AI response was empty. Nothing was charged.');
        }
        onResult(body.output, { provider: body.provider ?? 'ai', cached: body.cached === true });
        return {
          blob: new Blob([body.output], { type: 'text/plain;charset=utf-8' }),
          filename: `applykit-${unit.replace(/^ai-/, 'ai-').replace(/_/g, '-')}.txt`,
        };
      }}
    />
    {notice ? <div className="notice notice-warning" role="status">{notice}</div> : null}
  </div>;
}
