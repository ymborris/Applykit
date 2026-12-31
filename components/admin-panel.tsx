'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { SupabaseAuth } from '@/components/supabase-auth';
import { AdminOperations } from '@/components/admin-operations';
import { AdminAiControls } from '@/components/admin-ai-controls';
import { AdminSiteSettings } from '@/components/admin-site-settings';
import { Icon } from '@/components/icons';
import { useSupabaseSession } from '@/lib/use-supabase-session';

type Snapshot = {
  id: string;
  period: string;
  production_deploys: number;
  bandwidth_gb: number;
  requests: number;
  compute_gb_hours: number;
  team_pool_credits?: number | null;
  team_used_credits?: number | null;
  reset_date?: string | null;
  applykit_slice_credits?: number | null;
  applykit_used_credits?: number | null;
  reserve_credits?: number | null;
  marketlift_slice_credits?: number | null;
  notes: string | null;
  created_at: string;
};

type AiEvent = {
  id: string;
  provider: string;
  event_type: string;
  message: string;
  created_at: string;
};

type SpecRow = {
  slug: string;
  country_code: string;
  category_label: string;
  verification_status: string;
  launch_enabled: boolean;
  last_verified_date: string;
};

type AdminRow = { user_id: string; role: string; created_at: string };
type Counts = { profiles: number | null; ledger: number | null; purchases: number | null; downloads: number | null };

const features = [
  { href: '/passport-photo-maker', label: 'Passport Photo Maker', note: 'Catalog and compliance state' },
  { href: '/cv-maker', label: 'CV Maker', note: 'Local import, reviewed AI wording & PDF export' },
  { href: '/cover-letter-maker', label: 'Cover Letter Maker', note: 'Shared local profile & reviewed AI body' },
  { href: '/image-to-pdf', label: 'Image to PDF', note: 'Browser-local PDF creation' },
  { href: '/pdf/images', label: 'PDF to Image', note: 'Browser-local page-image ZIP' },
  { href: '/word-to-pdf', label: 'Word to PDF', note: 'Simplified local DOCX text rendering' },
  { href: '/pdf/word', label: 'PDF to Word', note: 'Browser-local editable DOCX' },
  { href: '/image-to-word', label: 'Image to Word', note: 'Browser-local DOCX image embedding' },
  { href: '/word-to-image', label: 'Word to Image', note: 'Simplified local page-image rendering' },
  { href: '/pdf/merge', label: 'PDF Merge', note: 'Browser-local merge' },
  { href: '/pdf/split', label: 'PDF Extract', note: 'Browser-local page selection' },
  { href: '/pdf/compress', label: 'PDF Rewrite', note: 'Browser-local rewrite' },
  { href: '/image/converter', label: 'Image Converter', note: 'Browser-local conversion' },
  { href: '/image/resize', label: 'Image Resize', note: 'Explicit pixel dimensions' },
  { href: '/image/compressor', label: 'Image Compressor', note: 'Quality and target size' },
  { href: '/background-remover', label: 'Background Remover', note: 'Local color removal & auto-crop' },
  { href: '/application-bundle', label: 'Application Review', note: 'Local previews; separate downloads or two-document ZIP' },
  { href: '/ats-checker', label: 'ATS Checker', note: 'Local keyword review' },
  { href: '/application-tracker', label: 'Application Tracker', note: 'Browser-local job pipeline' },
  { href: '/pdf/ocr', label: 'PDF OCR', note: 'Local English OCR' },
  { href: '/pdf/protect', label: 'PDF Protect', note: 'Local AES-256 encryption' },
  { href: '/pdf/sign', label: 'PDF Sign', note: 'Visible stamp only' },
  { href: '/seller/studio', label: 'Seller Studio', note: 'Listing packs & user-owned mockups' },
  { href: '/brand-kit', label: 'Brand Kit', note: 'Local brand asset export' },
  { href: '/billing', label: 'Billing', note: 'Sandbox billing & purchases' },
  { href: '/dashboard', label: 'Dashboard', note: 'Account tool shortcuts' },
  { href: '/account', label: 'Account', note: 'Auth and local profile' },
];

const emptyCounts: Counts = { profiles: null, ledger: null, purchases: null, downloads: null };

function remaining(pool?: number | null, used?: number | null): number | null {
  return pool !== null && pool !== undefined && used !== null && used !== undefined ? pool - used : null;
}

export function AdminPanel() {
  const { client, session, checked } = useSupabaseSession();
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [counts, setCounts] = useState<Counts>(emptyCounts);
  const [creditUsers, setCreditUsers] = useState<number | null>(null);
  const [totalCredits, setTotalCredits] = useState<number | null>(null);
  const [aiEvents, setAiEvents] = useState<AiEvent[]>([]);
  const [aiEventsAvailable, setAiEventsAvailable] = useState(true);
  const [budgetColumnsAvailable, setBudgetColumnsAvailable] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [snapshotForm, setSnapshotForm] = useState({ period: '', production_deploys: '0', bandwidth_gb: '0', requests: '0', compute_gb_hours: '0', team_pool_credits: '', team_used_credits: '', reset_date: '', applykit_slice_credits: '', applykit_used_credits: '', reserve_credits: '', marketlift_slice_credits: '', notes: '' });
  const [roleUserId, setRoleUserId] = useState('');
  const [role, setRole] = useState<'admin' | 'owner'>('admin');

  useEffect(() => {
    let active = true;
    setError('');
    setNotice('');
    if (!client || !session) {
      setIsAdmin(false);
      setIsOwner(false);
      setRoleLoaded(true);
      return () => { active = false; };
    }
    setRoleLoaded(false);

    async function load() {
      if (!client || !session) return;
      try {
        const [adminResult, ownerResult] = await Promise.all([client.rpc('is_admin'), client.rpc('is_owner')]);
        if (adminResult.error) throw adminResult.error;
        if (ownerResult.error) throw ownerResult.error;
        if (!active) return;
        const admin = adminResult.data === true;
        const owner = ownerResult.data === true;
        setIsAdmin(admin);
        setIsOwner(owner);
        if (!admin) {
          setRoleLoaded(true);
          return;
        }

        const [snapshotResult, budgetProbeResult, specResult, adminRowResult, profileResult, ledgerResult, purchaseResult, downloadResult, balanceResult, aiEventResult] = await Promise.all([
          client.from('credit_snapshots').select('*').order('created_at', { ascending: false }).limit(20),
          // Probe the optional columns without preventing ordinary snapshots
          // from working before migration 000007 is applied.
          client.from('credit_snapshots').select('team_pool_credits').limit(1),
          client.from('photo_specs').select('slug,country_code,category_label,verification_status,launch_enabled,last_verified_date').order('slug'),
          client.from('admins').select('user_id,role,created_at').order('created_at'),
          client.from('profiles').select('id', { count: 'exact', head: true }),
          client.from('credit_ledger').select('id', { count: 'exact', head: true }),
          client.from('purchases').select('id', { count: 'exact', head: true }),
          client.from('downloads').select('id', { count: 'exact', head: true }),
          client.from('credit_balances').select('current_balance'),
          // This table is optional until the local AI/admin migration is applied.
          // Its absence must not hide the other owner/admin data.
          client.from('ai_provider_events').select('id,provider,event_type,message,created_at').order('created_at', { ascending: false }).limit(20),
        ]);
        if (!active) return;
        if (snapshotResult.error) throw snapshotResult.error;
        setBudgetColumnsAvailable(!budgetProbeResult.error);
        if (specResult.error) throw specResult.error;
        if (adminRowResult.error) throw adminRowResult.error;
        setSnapshots((snapshotResult.data ?? []) as Snapshot[]);
        setSpecs((specResult.data ?? []) as SpecRow[]);
        setAdmins((adminRowResult.data ?? []) as AdminRow[]);
        setCounts({
          profiles: profileResult.error ? null : profileResult.count ?? 0,
          ledger: ledgerResult.error ? null : ledgerResult.count ?? 0,
          purchases: purchaseResult.error ? null : purchaseResult.count ?? 0,
          downloads: downloadResult.error ? null : downloadResult.count ?? 0,
        });
        if (balanceResult.error) {
          setCreditUsers(null);
          setTotalCredits(null);
        } else {
          const balances = (balanceResult.data ?? []) as Array<{ current_balance: number }>;
          setCreditUsers(balances.length);
          setTotalCredits(balances.reduce((total, balance) => total + balance.current_balance, 0));
        }
        setAiEventsAvailable(!aiEventResult.error);
        setAiEvents(aiEventResult.error ? [] : (aiEventResult.data ?? []) as AiEvent[]);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Admin data could not be loaded.');
      } finally {
        if (active) setRoleLoaded(true);
      }
    }
    load();
    return () => { active = false; };
  }, [client, session, refreshKey]);

  async function saveSnapshot(event: FormEvent) {
    event.preventDefault();
    if (!client || !session) return;
    const numericFields = ['production_deploys', 'bandwidth_gb', 'requests', 'compute_gb_hours'] as const;
    const optionalNumericFields = ['team_pool_credits', 'team_used_credits', 'applykit_slice_credits', 'applykit_used_credits', 'reserve_credits', 'marketlift_slice_credits'] as const;
    const invalidOptional = optionalNumericFields.some((field) => snapshotForm[field] !== '' && (!Number.isFinite(Number(snapshotForm[field])) || Number(snapshotForm[field]) < 0));
    const integerFields = ['production_deploys', 'requests', ...optionalNumericFields] as const;
    const invalidInteger = integerFields.some((field) => snapshotForm[field] !== '' && !Number.isInteger(Number(snapshotForm[field])));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(snapshotForm.period.trim()) || numericFields.some((field) => !Number.isFinite(Number(snapshotForm[field])) || Number(snapshotForm[field]) < 0) || invalidOptional || invalidInteger) {
      setError('Enter the period as YYYY-MM. Use non-negative numbers; deploys, requests, and credit amounts must be whole numbers.');
      return;
    }
    const hasBudgetInput = [
      snapshotForm.team_pool_credits, snapshotForm.team_used_credits, snapshotForm.reset_date,
      snapshotForm.applykit_slice_credits, snapshotForm.applykit_used_credits,
      snapshotForm.reserve_credits, snapshotForm.marketlift_slice_credits,
    ].some((value) => value !== '');
    if (hasBudgetInput && !budgetColumnsAvailable) {
      setError('The optional Netlify budget columns require migration 20261228000007_ai_suggestions_admin.sql. Ordinary hosting snapshots can still be saved; reload after applying that migration.');
      return;
    }
    const budgetValues = {
      team_pool_credits: snapshotForm.team_pool_credits === '' ? null : Number(snapshotForm.team_pool_credits),
      team_used_credits: snapshotForm.team_used_credits === '' ? null : Number(snapshotForm.team_used_credits),
      reset_date: snapshotForm.reset_date || null,
      applykit_slice_credits: snapshotForm.applykit_slice_credits === '' ? null : Number(snapshotForm.applykit_slice_credits),
      applykit_used_credits: snapshotForm.applykit_used_credits === '' ? null : Number(snapshotForm.applykit_used_credits),
      reserve_credits: snapshotForm.reserve_credits === '' ? null : Number(snapshotForm.reserve_credits),
      marketlift_slice_credits: snapshotForm.marketlift_slice_credits === '' ? null : Number(snapshotForm.marketlift_slice_credits),
    };
    setSavingSnapshot(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await client.from('credit_snapshots').insert({
        period: snapshotForm.period.trim(),
        production_deploys: Number(snapshotForm.production_deploys),
        bandwidth_gb: Number(snapshotForm.bandwidth_gb),
        requests: Number(snapshotForm.requests),
        compute_gb_hours: Number(snapshotForm.compute_gb_hours),
        ...(hasBudgetInput ? budgetValues : {}),
        notes: snapshotForm.notes.trim() || null,
        entered_by: session.user.id,
      });
      if (insertError) setError(insertError.message);
      else {
        setNotice('Hosting snapshot saved to the ApplyKit project.');
        setSnapshotForm({ period: '', production_deploys: '0', bandwidth_gb: '0', requests: '0', compute_gb_hours: '0', team_pool_credits: '', team_used_credits: '', reset_date: '', applykit_slice_credits: '', applykit_used_credits: '', reserve_credits: '', marketlift_slice_credits: '', notes: '' });
        setRefreshKey((key) => key + 1);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The snapshot could not be saved.');
    } finally {
      setSavingSnapshot(false);
    }
  }

  async function grantRole(event: FormEvent) {
    event.preventDefault();
    if (!client || !session || !isOwner) return;
    const userId = roleUserId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
      setError('Enter a valid auth user UUID.');
      return;
    }
    if (userId === session.user.id && role !== 'owner') {
      setError('Keep the current owner signed in as owner; assign another owner first.');
      return;
    }
    setSavingRole(true); setError(''); setNotice('');
    const { error: roleError } = await client.from('admins').upsert({ user_id: userId, role }, { onConflict: 'user_id' });
    setSavingRole(false);
    if (roleError) setError(roleError.message);
    else {
      setNotice(`Role saved for ${userId}.`);
      setRoleUserId('');
      setRefreshKey((key) => key + 1);
    }
  }

  const latestBudget = snapshots.find((snapshot) => snapshot.team_pool_credits != null || snapshot.team_used_credits != null || snapshot.reset_date || snapshot.applykit_slice_credits != null);
  const teamRemaining = remaining(latestBudget?.team_pool_credits, latestBudget?.team_used_credits);
  const applykitRemaining = remaining(latestBudget?.applykit_slice_credits, latestBudget?.applykit_used_credits);

  if (!checked) return <div className="notice">Checking admin access…</div>;
  if (!client) return <div className="notice notice-primary"><strong>Local mode</strong><p className="small">Supabase is not configured. Admin data and owner roles require the ApplyKit project URL and publishable key.</p></div>;
  if (!session) return <div className="card"><h2>Admin registration &amp; sign in</h2><p>Create an account with your email and password, or sign in. The configured founder email receives owner access automatically after email confirmation.</p><SupabaseAuth redirectPath="/admin" /><div className="divider" /><Link className="button button-secondary" href="/account">Visitor account settings</Link></div>;
  if (!roleLoaded) return <div className="notice">Checking owner role and loading admin data…</div>;
  if (!isAdmin) return <div className="card"><h2>Owner access required</h2><div className="notice notice-warning">This account is signed in, but it is not an admin. Owner access is assigned only after the configured founder email is confirmed. If this is the founder account, confirm the email and sign in again.</div><Link className="button button-secondary" href="/account">Account settings</Link></div>;

  return (
    <div className="admin-panel">
      <div className="catalog-status" style={{ marginBottom: 20 }}>
        <strong>{isOwner ? 'Owner control center' : 'Admin control center'}</strong>
        <span>{isOwner ? 'Full owner role · role management enabled' : 'Admin data access · owner role required for role management'}</span>
      </div>
      <div className="notice notice-primary" style={{ marginBottom: 20 }}>
        <strong>Owner test access does not bypass launch gates</strong>
        <p className="small">All implemented platform tools and admin data are available to this role. Official photo verification, production payments, deployment credits, and production MVP approval remain separate gates.</p>
      </div>
      {error ? <div className="notice notice-error" role="alert" style={{ marginBottom: 16 }}>{error}</div> : null}
      {notice ? <div className="notice notice-success" style={{ marginBottom: 16 }}>{notice}</div> : null}

      <nav className="admin-section-nav" aria-label="Admin sections">
        <a href="#owner-platform-controls">Payments &amp; credits</a>
        <a href="#owner-catalog-controls">Catalog toggles</a>
        <a href="#owner-email-access">Email access grants</a>
        <a href="#credits-dashboard">Users &amp; Netlify monitoring</a>
        <a href="#site-settings">Site design &amp; content</a>
        <a href="#hosting-snapshots">Hosting snapshots</a>
      </nav>
      <AdminOperations client={client} session={session} isOwner={isOwner} onChanged={() => setRefreshKey((key) => key + 1)} />

      <AdminSiteSettings client={client} onChanged={() => setRefreshKey((key) => key + 1)} />

      <section className="card">
        <h2>Platform features</h2>
        <p className="small">Owner/admin shortcuts to every implemented tool. Gated features are labeled rather than simulated.</p>
        <div className="grid-3">{features.map((feature) => <article className="card" key={feature.href} style={{ padding: 16 }}><h3 style={{ fontSize: 16 }}>{feature.label}</h3><p className="small">{feature.note}</p><Link href={feature.href}>Open →</Link></article>)}</div>
      </section>

      <section className="card credits-dashboard" id="credits-dashboard">
        <div className="card-heading-row"><div><span className="eyebrow">TWO SEPARATE BALANCES</span><h2>Credits dashboard</h2></div><Icon name="credits" className="card-heading-icon" /></div>
        <p className="small">ApplyKit user credits and Netlify team deployment credits are different. Values below use ApplyKit RLS or your manual snapshots; a dash means unavailable, not zero.</p>
        <h3>ApplyKit user credit activity</h3>
        <div className="stat-grid">
          <div className="stat"><span>Registered profiles (users)</span><strong>{counts.profiles ?? '—'}</strong></div>
          <div className="stat"><span>Credit users</span><strong>{creditUsers ?? '—'}</strong></div>
          <div className="stat"><span>Current credits</span><strong>{totalCredits ?? '—'}</strong></div>
          <div className="stat"><span>Ledger entries</span><strong>{counts.ledger ?? '—'}</strong></div>
          <div className="stat"><span>Purchases / downloads</span><strong>{counts.purchases ?? '—'} / {counts.downloads ?? '—'}</strong></div>
        </div>
        <p className="small muted">Registered profiles are the account rows created by ApplyKit’s auth trigger. Credit users are accounts with a credit-balance row; a dash means the owner could not read that value.</p>
        <h3>Manual Netlify team budget</h3>
        {latestBudget ? <>
          <div className="stat-grid stat-grid-four">
            <div className="stat"><span>Team pool</span><strong>{latestBudget.team_pool_credits ?? '—'}</strong></div>
            <div className="stat"><span>Team used</span><strong>{latestBudget.team_used_credits ?? '—'}</strong></div>
            <div className="stat"><span>Team remaining</span><strong>{teamRemaining ?? '—'}</strong></div>
            <div className="stat"><span>Reset date</span><strong>{latestBudget.reset_date || '—'}</strong></div>
          </div>
          <div className="stat-grid stat-grid-three">
            <div className="stat"><span>ApplyKit slice</span><strong>{latestBudget.applykit_slice_credits ?? '—'}</strong></div>
            <div className="stat"><span>ApplyKit used (manual)</span><strong>{latestBudget.applykit_used_credits ?? '—'}</strong></div>
            <div className="stat"><span>ApplyKit remaining</span><strong>{applykitRemaining ?? '—'}</strong></div>
          </div>
          <p className="small muted">Netlify reports team totals, not reliable per-site splits. ApplyKit used/remaining values are manual estimates, not API actuals. Reserve: {latestBudget.reserve_credits ?? '—'} · MarketLift slice: {latestBudget.marketlift_slice_credits ?? '—'}.</p>
        </> : <div className="notice">No manual Netlify budget snapshot has been entered yet. Add one below; a manually noted balance is not a live reading.</div>}
      </section>

      {isAdmin ? <AdminAiControls /> : null}

      <section className="card ai-health" id="ai-provider-health">
        <div className="card-heading-row"><div><span className="eyebrow">SERVER-SIDE HEALTH</span><h2>AI provider notifications</h2></div><Icon name="sparkles" className="card-heading-icon" /></div>
        <p className="small">Errors, quota limits, and fallback events are recorded without prompts, profile text, provider responses, or uploaded documents.</p>
        {!aiEventsAvailable ? <div className="notice notice-warning"><strong>AI event log is not migrated yet.</strong><p className="small">Migration <code>20261228000007_ai_suggestions_admin.sql</code> is local-only in this workspace. Apply it to ApplyKit later with separate approval to enable persistent admin notifications.</p></div> : aiEvents.length ? <div className="table-wrap"><table><thead><tr><th>When</th><th>Provider</th><th>Event</th><th>Safe message</th></tr></thead><tbody>{aiEvents.map((event) => <tr key={event.id}><td>{new Date(event.created_at).toLocaleString()}</td><td>{event.provider}</td><td><span className={`event-badge event-${event.event_type}`}>{event.event_type}</span></td><td>{event.message}</td></tr>)}</tbody></table></div> : <div className="notice notice-success">No AI provider errors, quota limits, or fallback events have been recorded.</div>}
      </section>

      <section className="card">
        <h2>Photo specification catalog</h2>
        <p className="small">Admins can read draft, conflict, and retired records. Public read remains limited to verified, launch-enabled rows.</p>
        {specs.length ? <div className="table-wrap"><table><thead><tr><th>Slug</th><th>Country</th><th>Category</th><th>Status</th><th>Launch</th></tr></thead><tbody>{specs.map((spec) => <tr key={spec.slug}><td className="mono">{spec.slug}</td><td>{spec.country_code}</td><td>{spec.category_label}</td><td>{spec.verification_status}</td><td>{spec.launch_enabled ? 'Yes' : 'No'}</td></tr>)}</tbody></table></div> : <div className="notice">No photo specification rows are seeded. Research remains in the build spec; no unverified preset is public.</div>}
      </section>

      <section className="card" id="hosting-snapshots">
        <h2>Hosting snapshots</h2>
        <p className="small">Enter actual Netlify Billing → Usage values manually. These are not Netlify API readings and must not be presented as per-site actuals.</p>
        <form onSubmit={saveSnapshot}>
          <div className="form-row">
            <div className="field"><label htmlFor="snapshot-period">Period (YYYY-MM)</label><input id="snapshot-period" value={snapshotForm.period} onChange={(event) => setSnapshotForm({ ...snapshotForm, period: event.target.value })} placeholder="2026-12" required /></div>
            <div className="field"><label htmlFor="snapshot-deploys">Production deploys</label><input id="snapshot-deploys" type="number" min="0" value={snapshotForm.production_deploys} onChange={(event) => setSnapshotForm({ ...snapshotForm, production_deploys: event.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label htmlFor="snapshot-bandwidth">Bandwidth (GB)</label><input id="snapshot-bandwidth" type="number" min="0" step="any" value={snapshotForm.bandwidth_gb} onChange={(event) => setSnapshotForm({ ...snapshotForm, bandwidth_gb: event.target.value })} /></div>
            <div className="field"><label htmlFor="snapshot-requests">Requests</label><input id="snapshot-requests" type="number" min="0" value={snapshotForm.requests} onChange={(event) => setSnapshotForm({ ...snapshotForm, requests: event.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label htmlFor="snapshot-compute">Compute (GB-hour)</label><input id="snapshot-compute" type="number" min="0" step="any" value={snapshotForm.compute_gb_hours} onChange={(event) => setSnapshotForm({ ...snapshotForm, compute_gb_hours: event.target.value })} /></div>
            <div className="field"><label htmlFor="snapshot-notes">Notes</label><input id="snapshot-notes" value={snapshotForm.notes} onChange={(event) => setSnapshotForm({ ...snapshotForm, notes: event.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label htmlFor="snapshot-team-pool">Netlify team pool (credits)</label><input id="snapshot-team-pool" type="number" min="0" value={snapshotForm.team_pool_credits} onChange={(event) => setSnapshotForm({ ...snapshotForm, team_pool_credits: event.target.value })} placeholder="Manual actual" /></div>
            <div className="field"><label htmlFor="snapshot-team-used">Netlify team used (credits)</label><input id="snapshot-team-used" type="number" min="0" value={snapshotForm.team_used_credits} onChange={(event) => setSnapshotForm({ ...snapshotForm, team_used_credits: event.target.value })} placeholder="Manual actual" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label htmlFor="snapshot-reset-date">Team reset date</label><input id="snapshot-reset-date" type="date" value={snapshotForm.reset_date} onChange={(event) => setSnapshotForm({ ...snapshotForm, reset_date: event.target.value })} /></div>
            <div className="field"><label htmlFor="snapshot-applykit-slice">ApplyKit internal slice</label><input id="snapshot-applykit-slice" type="number" min="0" value={snapshotForm.applykit_slice_credits} onChange={(event) => setSnapshotForm({ ...snapshotForm, applykit_slice_credits: event.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label htmlFor="snapshot-applykit-used">ApplyKit used (manual estimate)</label><input id="snapshot-applykit-used" type="number" min="0" value={snapshotForm.applykit_used_credits} onChange={(event) => setSnapshotForm({ ...snapshotForm, applykit_used_credits: event.target.value })} /></div>
            <div className="field"><label htmlFor="snapshot-reserve">Shared reserve</label><input id="snapshot-reserve" type="number" min="0" value={snapshotForm.reserve_credits} onChange={(event) => setSnapshotForm({ ...snapshotForm, reserve_credits: event.target.value })} /></div>
          </div>
          <div className="field"><label htmlFor="snapshot-marketlift-slice">MarketLift internal slice</label><input id="snapshot-marketlift-slice" type="number" min="0" value={snapshotForm.marketlift_slice_credits} onChange={(event) => setSnapshotForm({ ...snapshotForm, marketlift_slice_credits: event.target.value })} /></div>
          <p className="small muted">New budget fields require <code>20261228000007_ai_suggestions_admin.sql</code>. Ordinary hosting snapshots can still be saved before then; reload after applying the migration.</p>
          <button className="button button-primary" type="submit" disabled={savingSnapshot}>{savingSnapshot ? 'Saving…' : 'Save snapshot'}</button>
        </form>
        {snapshots.length ? <div className="table-wrap" style={{ marginTop: 20 }}><table><thead><tr><th>Period</th><th>Deploys</th><th>GB</th><th>Requests</th><th>GB-hour</th><th>Entered</th></tr></thead><tbody>{snapshots.map((snapshot) => <tr key={snapshot.id}><td>{snapshot.period}</td><td>{snapshot.production_deploys}</td><td>{snapshot.bandwidth_gb}</td><td>{snapshot.requests}</td><td>{snapshot.compute_gb_hours}</td><td>{new Date(snapshot.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="small muted" style={{ marginTop: 16 }}>No snapshots entered yet.</p>}
      </section>

      <section className="card">
        <h2>Admin roles</h2>
        <p className="small">Roles reference ApplyKit auth user UUIDs, not organization member IDs or email addresses. Only the owner can grant or change roles.</p>
        {admins.length ? <div className="table-wrap"><table><thead><tr><th>Auth user UUID</th><th>Role</th><th>Assigned</th></tr></thead><tbody>{admins.map((admin) => <tr key={admin.user_id}><td className="mono">{admin.user_id}</td><td>{admin.role === 'owner' ? 'Owner' : 'Admin'}</td><td>{new Date(admin.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <div className="notice notice-warning">No owner is assigned yet. The configured founder email receives owner access after email confirmation.</div>}
        {isOwner ? <form onSubmit={grantRole} style={{ marginTop: 20 }}><div className="form-row"><div className="field"><label htmlFor="role-user-id">Auth user UUID</label><input id="role-user-id" value={roleUserId} onChange={(event) => setRoleUserId(event.target.value)} placeholder="00000000-0000-4000-8000-000000000000" required /></div><div className="field"><label htmlFor="role-value">Role</label><select id="role-value" value={role} onChange={(event) => setRole(event.target.value as 'admin' | 'owner')}><option value="admin">Admin</option><option value="owner">Owner</option></select></div></div><button className="button button-primary" type="submit" disabled={savingRole}>{savingRole ? 'Saving…' : 'Grant / update role'}</button></form> : <div className="notice">Owner role required to manage roles.</div>}
      </section>
    </div>
  );
}
