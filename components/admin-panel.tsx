'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { SupabaseAuth } from '@/components/supabase-auth';
import { useSupabaseSession } from '@/lib/use-supabase-session';

type Snapshot = {
  id: string;
  period: string;
  production_deploys: number;
  bandwidth_gb: number;
  requests: number;
  compute_gb_hours: number;
  notes: string | null;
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
  { href: '/cv-maker', label: 'CV Maker', note: 'Profile and PDF export' },
  { href: '/cover-letter-maker', label: 'Cover Letter Maker', note: 'Shared local profile' },
  { href: '/image-to-pdf', label: 'Image to PDF', note: 'Browser-local PDF creation' },
  { href: '/pdf/merge', label: 'PDF Merge', note: 'Browser-local merge' },
  { href: '/pdf/split', label: 'PDF Extract', note: 'Browser-local page selection' },
  { href: '/pdf/compress', label: 'PDF Rewrite', note: 'Browser-local rewrite' },
  { href: '/image/converter', label: 'Image Converter', note: 'Browser-local conversion' },
  { href: '/image/resize', label: 'Image Resize', note: 'Explicit pixel dimensions' },
  { href: '/image/compressor', label: 'Image Compressor', note: 'Quality and target size' },
  { href: '/background-remover', label: 'Background Remover', note: 'Model gate remains' },
  { href: '/application-bundle', label: 'Application Bundle', note: 'Local document ZIP' },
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

export function AdminPanel() {
  const { client, session, checked } = useSupabaseSession();
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [counts, setCounts] = useState<Counts>(emptyCounts);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [snapshotForm, setSnapshotForm] = useState({ period: '', production_deploys: '0', bandwidth_gb: '0', requests: '0', compute_gb_hours: '0', notes: '' });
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

        const [snapshotResult, specResult, adminRowResult, profileResult, ledgerResult, purchaseResult, downloadResult] = await Promise.all([
          client.from('credit_snapshots').select('*').order('created_at', { ascending: false }).limit(20),
          client.from('photo_specs').select('slug,country_code,category_label,verification_status,launch_enabled,last_verified_date').order('slug'),
          client.from('admins').select('user_id,role,created_at').order('created_at'),
          client.from('profiles').select('id', { count: 'exact', head: true }),
          client.from('credit_ledger').select('id', { count: 'exact', head: true }),
          client.from('purchases').select('id', { count: 'exact', head: true }),
          client.from('downloads').select('id', { count: 'exact', head: true }),
        ]);
        if (!active) return;
        if (snapshotResult.error) throw snapshotResult.error;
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
    if (!snapshotForm.period.trim() || numericFields.some((field) => !Number.isFinite(Number(snapshotForm[field])) || Number(snapshotForm[field]) < 0)) {
      setError('Enter a period and non-negative numeric hosting values.');
      return;
    }
    setSavingSnapshot(true); setError(''); setNotice('');
    const { error: insertError } = await client.from('credit_snapshots').insert({
      period: snapshotForm.period.trim(),
      production_deploys: Number(snapshotForm.production_deploys),
      bandwidth_gb: Number(snapshotForm.bandwidth_gb),
      requests: Number(snapshotForm.requests),
      compute_gb_hours: Number(snapshotForm.compute_gb_hours),
      notes: snapshotForm.notes.trim() || null,
      entered_by: session.user.id,
    });
    setSavingSnapshot(false);
    if (insertError) setError(insertError.message);
    else {
      setNotice('Hosting snapshot saved to the ApplyKit project.');
      setSnapshotForm({ period: '', production_deploys: '0', bandwidth_gb: '0', requests: '0', compute_gb_hours: '0', notes: '' });
      setRefreshKey((key) => key + 1);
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
        <p className="small">All implemented platform tools and admin data are available to this role. Official photo verification, background-model approval, production payments, deployment credits, and production MVP approval remain separate gates.</p>
      </div>
      {error ? <div className="notice notice-error" role="alert" style={{ marginBottom: 16 }}>{error}</div> : null}
      {notice ? <div className="notice notice-success" style={{ marginBottom: 16 }}>{notice}</div> : null}

      <section className="card">
        <h2>Platform features</h2>
        <p className="small">Owner/admin shortcuts to every implemented tool. Gated features are labeled rather than simulated.</p>
        <div className="grid-3">{features.map((feature) => <article className="card" key={feature.href} style={{ padding: 16 }}><h3 style={{ fontSize: 16 }}>{feature.label}</h3><p className="small">{feature.note}</p><Link href={feature.href}>Open →</Link></article>)}</div>
      </section>

      <section className="card">
        <h2>Platform data</h2>
        <div className="stat-grid">
          <div className="stat"><span>Profiles</span><strong>{counts.profiles ?? '—'}</strong></div>
          <div className="stat"><span>Credit ledger entries</span><strong>{counts.ledger ?? '—'}</strong></div>
          <div className="stat"><span>Purchases</span><strong>{counts.purchases ?? '—'}</strong></div>
        </div>
        <p className="small muted">Counts use ApplyKit RLS. A dash means the count was unavailable; it is not a zero.</p>
      </section>

      <section className="card">
        <h2>Photo specification catalog</h2>
        <p className="small">Admins can read draft, conflict, and retired records. Public read remains limited to verified, launch-enabled rows.</p>
        {specs.length ? <div className="table-wrap"><table><thead><tr><th>Slug</th><th>Country</th><th>Category</th><th>Status</th><th>Launch</th></tr></thead><tbody>{specs.map((spec) => <tr key={spec.slug}><td className="mono">{spec.slug}</td><td>{spec.country_code}</td><td>{spec.category_label}</td><td>{spec.verification_status}</td><td>{spec.launch_enabled ? 'Yes' : 'No'}</td></tr>)}</tbody></table></div> : <div className="notice">No photo specification rows are seeded. Research remains in the build spec; no unverified preset is public.</div>}
      </section>

      <section className="card">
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
