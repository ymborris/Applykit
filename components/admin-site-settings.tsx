'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

type Props = { client: SupabaseClient; onChanged?: () => void };

const FONTS = [
  { value: 'default', label: 'Default (site standard)' },
  { value: 'sans', label: 'Helvetica / Arial (sans)' },
  { value: 'serif', label: 'Georgia / Times (serif)' },
  { value: 'system', label: 'System UI' },
  { value: 'mono', label: 'Monospace' },
];

const PROMPT_UNITS = [
  'ai-essay', 'advanced-grammar', 'ai-summary', 'ai-flashcards', 'ai-practice-test',
  'paraphraser', 'seller-keyword-ai', 'listing-improver', 'review-insights-ai', 'plagiarism-report',
];

type SettingsState = {
  theme_color: string;
  font_family: string;
  custom_css: string;
  logo_url: string;
  favicon_url: string;
  promo_text: string;
  discount_percent: string;
};

const EMPTY: SettingsState = { theme_color: '', font_family: 'default', custom_css: '', logo_url: '', favicon_url: '', promo_text: '', discount_percent: '0' };

/**
 * Founder-facing site editor (inspired by the MarketLift admin panel): theme
 * color, font, custom CSS, logo/favicon uploads, promo banner + checkout
 * discount, and per-unit AI prompt guidance. Saves go through the
 * update_site_setting owner RPC; logo/favicon files upload to the public
 * site-assets storage bucket. Secrets never live in this table.
 */
export function AdminSiteSettings({ client, onChanged }: Props) {
  const [settings, setSettings] = useState<SettingsState>(EMPTY);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [overrideUnit, setOverrideUnit] = useState(PROMPT_UNITS[0]);
  const [overrideText, setOverrideText] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await client.from('site_settings').select('key,value');
        if (!active) return;
        if (error) { setError('Site settings could not be loaded. Apply migration 000021 first.'); return; }
        const map: SettingsState = { ...EMPTY };
        const loadedOverrides: Record<string, string> = {};
        for (const row of (data ?? []) as Array<{ key: string; value: string }>) {
          if (row.key === 'ai_prompt_overrides') {
            try {
              const parsed = JSON.parse(row.value) as Record<string, string>;
              if (parsed && typeof parsed === 'object') Object.assign(loadedOverrides, parsed);
            } catch { /* ignore malformed JSON */ }
            continue;
          }
          if (row.key in map) (map as Record<string, string>)[row.key] = String(row.value ?? '');
        }
        setSettings(map);
        setOverrides(loadedOverrides);
      } catch {
        if (active) setError('Site settings could not be loaded. Apply migration 000021 first.');
      }
    })();
    return () => { active = false; };
  }, [client]);

  async function save(key: string, value: string, label: string) {
    setBusy(true); setError(''); setStatus('');
    const { error: rpcError } = await client.rpc('update_site_setting', { p_key: key, p_value: value });
    setBusy(false);
    if (rpcError) { setError(`${label}: ${rpcError.message}`); return; }
    setStatus(`${label} saved — live within a minute on the site.`);
    onChanged?.();
  }

  async function uploadAsset(file: File, key: 'logo_url' | 'favicon_url', label: string) {
    if (!/^(image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon|svg\+xml))$/.test(file.type)) {
      setError(`${label}: choose a PNG, JPG, WebP, SVG, or ICO image.`);
      return;
    }
    if (file.size > 512 * 1024) { setError(`${label}: keep the file under 512 KB.`); return; }
    setBusy(true); setError(''); setStatus('');
    const path = `${key === 'logo_url' ? 'logo' : 'favicon'}-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    const { error: uploadError } = await client.storage.from('site-assets').upload(path, file, { upsert: false });
    if (uploadError) { setBusy(false); setError(`${label}: ${uploadError.message}`); return; }
    const { data } = client.storage.from('site-assets').getPublicUrl(path);
    const url = data?.publicUrl || '';
    setBusy(false);
    if (!url) { setError(`${label}: upload succeeded but the public URL could not be resolved.`); return; }
    setSettings((current) => ({ ...current, [key]: url }));
    await save(key, url, label);
  }

  async function saveOverride() {
    const next = { ...overrides };
    if (overrideText.trim()) next[overrideUnit] = overrideText.trim().slice(0, 2000);
    else delete next[overrideUnit];
    setOverrides(next);
    await save('ai_prompt_overrides', JSON.stringify(next), `Prompt guidance for ${overrideUnit}`);
  }

  function field(key: keyof SettingsState) {
    return {
      value: settings[key],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setSettings((current) => ({ ...current, [key]: event.target.value })),
    };
  }

  return <section className="card" id="site-settings">
    <h2>Site design &amp; content</h2>
    <p className="small">MarketLift-style quick editing: theme, font, custom CSS, logo, favicon, promo banner, checkout discount, and AI prompt guidance. Changes go live within a minute. Secrets and API keys are never stored here.</p>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {status ? <div className="notice notice-success" role="status">{status}</div> : null}

    <div className="form-row">
      <div className="field"><label htmlFor="site-theme-color">Theme color (brand primary)</label>
        <div className="form-actions">
          <input id="site-theme-color" type="color" value={settings.theme_color || '#5b4bdb'} onChange={(event) => setSettings((c) => ({ ...c, theme_color: event.target.value }))} />
          <input id="site-theme-hex" value={settings.theme_color} onChange={field('theme_color').onChange} placeholder="#5b4bdb" maxLength={7} />
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => save('theme_color', settings.theme_color, 'Theme color')}>Save color</button>
        </div>
      </div>
      <div className="field"><label htmlFor="site-font">Font</label>
        <div className="form-actions">
          <select id="site-font" {...field('font_family')}>{FONTS.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}</select>
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => save('font_family', settings.font_family, 'Font')}>Save font</button>
        </div>
      </div>
    </div>

    <div className="field"><label htmlFor="site-custom-css">Custom CSS (applied site-wide)</label>
      <textarea id="site-custom-css" rows={6} {...field('custom_css')} placeholder={'.site-footer { letter-spacing: 0.2px; }'} />
      <div className="form-actions"><button className="button button-secondary" type="button" disabled={busy} onClick={() => save('custom_css', settings.custom_css, 'Custom CSS')}>Save CSS</button></div>
    </div>

    <div className="form-row">
      <div className="field"><label htmlFor="site-logo-upload">Site logo (header, ≤512 KB)</label>
        <input id="site-logo-upload" type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAsset(file, 'logo_url', 'Logo'); }} />
        {settings.logo_url ? <p className="small muted">Current: <a href={settings.logo_url} target="_blank" rel="noreferrer">{settings.logo_url.slice(0, 60)}…</a></p> : <p className="small muted">No logo uploaded — the default ApplyKit mark shows.</p>}
      </div>
      <div className="field"><label htmlFor="site-favicon-upload">Favicon (≤512 KB)</label>
        <input id="site-favicon-upload" type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAsset(file, 'favicon_url', 'Favicon'); }} />
        {settings.favicon_url ? <p className="small muted">Current: <a href={settings.favicon_url} target="_blank" rel="noreferrer">{settings.favicon_url.slice(0, 60)}…</a></p> : <p className="small muted">No favicon uploaded — the default shows.</p>}
      </div>
    </div>

    <h3>Promotion &amp; discounts</h3>
    <div className="form-row">
      <div className="field"><label htmlFor="site-promo-text">Promo banner text (pricing page)</label>
        <div className="form-actions"><input id="site-promo-text" {...field('promo_text')} maxLength={300} placeholder="New Year sale — everything 20% off!" /><button className="button button-secondary" type="button" disabled={busy} onClick={() => save('promo_text', settings.promo_text, 'Promo banner')}>Save banner</button></div>
      </div>
      <div className="field"><label htmlFor="site-discount">Checkout discount % (0–50, applied automatically)</label>
        <div className="form-actions"><input id="site-discount" type="number" min="0" max="50" {...field('discount_percent')} /><button className="button button-secondary" type="button" disabled={busy} onClick={() => save('discount_percent', String(Math.max(0, Math.min(50, Math.floor(Number(settings.discount_percent) || 0)))), 'Checkout discount')}>Save discount</button></div>
        <small>Applies to real checkout amounts server-side; PayPal orders always match the discounted purchase row.</small>
      </div>
    </div>

    <h3>AI prompt guidance (per feature)</h3>
    <p className="small">Optional extra instructions appended to a feature's prompt (tone, formatting, audience). Leave empty to clear a unit's guidance.</p>
    <div className="form-row">
      <div className="field"><label htmlFor="site-override-unit">Feature</label>
        <select id="site-override-unit" value={overrideUnit} onChange={(event) => { setOverrideUnit(event.target.value); setOverrideText(overrides[event.target.value] ?? ''); }}>
          {PROMPT_UNITS.map((unit) => <option key={unit} value={unit}>{unit}{overrides[unit] ? ' · guided' : ''}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="site-override-text">Guidance</label>
        <textarea id="site-override-text" rows={3} value={overrideText} onChange={(event) => setOverrideText(event.target.value)} maxLength={2000} placeholder="Example: keep the tone formal and British-English." />
      </div>
    </div>
    <div className="form-actions"><button className="button button-secondary" type="button" disabled={busy} onClick={saveOverride}>Save prompt guidance</button></div>
  </section>;
}
