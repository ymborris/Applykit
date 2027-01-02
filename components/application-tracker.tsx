'use client';

import { useEffect, useMemo, useState } from 'react';
import { downloadBlob } from '@/lib/image';
import {
  APPLICATION_STATUSES,
  applicationsToCsv,
  createApplication,
  parseApplications,
  updateApplication,
  type ApplicationRecord,
  type ApplicationStatus,
} from '@/lib/application-tracker';

const storageKey = 'applykit-application-tracker-v1';
const emptyForm = { company: '', role: '', jobUrl: '', appliedAt: '', notes: '' };

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `application-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatDate(value: string) {
  if (!value) return 'Not dated';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export function ApplicationTracker() {
  const [records, setRecords] = useState<ApplicationRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | ApplicationStatus>('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      setRecords(saved ? parseApplications(JSON.parse(saved)) : []);
    } catch {
      setError('The locally saved tracker could not be read. You can start a new tracker.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(records));
    } catch {
      setError('This browser could not save the tracker locally.');
    }
  }, [records, loaded]);

  const visible = useMemo(() => records.filter((record) => {
    if (filter !== 'all' && record.status !== filter) return false;
    const needle = query.trim().toLowerCase();
    return !needle || `${record.company} ${record.role} ${record.notes}`.toLowerCase().includes(needle);
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [records, filter, query]);

  function changeForm(field: keyof typeof emptyForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setNotice('');
  }

  function save() {
    setError(''); setNotice('');
    try {
      if (editingId) {
        setRecords((current) => current.map((record) => record.id === editingId ? updateApplication(record, form) : record));
        setNotice('Application updated in this browser.');
      } else {
        const record = createApplication({ ...form, status: 'saved' }, newId());
        setRecords((current) => [record, ...current]);
        setNotice('Application added to the local tracker.');
      }
      setForm(emptyForm);
      setEditingId(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The application could not be saved.');
    }
  }

  function edit(record: ApplicationRecord) {
    setEditingId(record.id);
    setForm({ company: record.company, role: record.role, jobUrl: record.jobUrl, appliedAt: record.appliedAt, notes: record.notes });
    setError(''); setNotice('');
  }

  function changeStatus(id: string, status: ApplicationStatus) {
    setRecords((current) => current.map((record) => record.id === id ? updateApplication(record, { status }) : record));
    setNotice('Status updated in this browser.');
  }

  function remove(id: string) {
    setRecords((current) => current.filter((record) => record.id !== id));
    if (editingId === id) { setEditingId(null); setForm(emptyForm); }
    setNotice('Application removed from this browser.');
  }

  function exportCsv() {
    if (!records.length) return;
    downloadBlob(new Blob([applicationsToCsv(records)], { type: 'text/csv;charset=utf-8' }), 'applykit-application-tracker.csv');
  }

  return (
    <div>
      <div className="notice notice-primary" style={{ marginBottom: 20 }}><strong>Local tracker</strong><p className="small">Jobs are saved only in this browser. Cloud sync is not enabled, so export a CSV if you need a backup.</p></div>
      <div className="grid-2">
        <section className="card">
          <h2>{editingId ? 'Edit application' : 'Add an application'}</h2>
          <div className="field"><label htmlFor="tracker-company">Company</label><input id="tracker-company" value={form.company} onChange={(event) => changeForm('company', event.target.value)} /></div>
          <div className="field"><label htmlFor="tracker-role">Role</label><input id="tracker-role" value={form.role} onChange={(event) => changeForm('role', event.target.value)} /></div>
          <div className="form-row">
            <div className="field"><label htmlFor="tracker-url">Job URL (optional)</label><input id="tracker-url" type="url" value={form.jobUrl} onChange={(event) => changeForm('jobUrl', event.target.value)} placeholder="https://…" /></div>
            <div className="field"><label htmlFor="tracker-date">Applied date (optional)</label><input id="tracker-date" type="date" value={form.appliedAt} onChange={(event) => changeForm('appliedAt', event.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor="tracker-notes">Notes</label><textarea id="tracker-notes" value={form.notes} onChange={(event) => changeForm('notes', event.target.value)} rows={5} /></div>
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={save}>{editingId ? 'Save changes' : 'Add application'}</button>{editingId ? <button className="button button-secondary" type="button" onClick={() => { setEditingId(null); setForm(emptyForm); }}>Cancel edit</button> : null}</div>
        </section>
        <section className="card">
          <h2>Pipeline</h2>
          <div className="stat-grid">{APPLICATION_STATUSES.slice(0, 3).map((status) => <div className="stat" key={status}><span>{status}</span><strong>{records.filter((record) => record.status === status).length}</strong></div>)}</div>
          <p className="small muted">Use the status menu on each saved application to move it through saved, applied, interview, offer, rejected, or archived.</p>
          <div className="form-actions"><button className="button button-secondary" type="button" onClick={exportCsv} disabled={!records.length}>Export CSV</button></div>
        </section>
      </div>
      <section className="card" style={{ marginTop: 18 }}>
        <div className="section-heading" style={{ marginBottom: 16 }}><h2 style={{ marginBottom: 0 }}>Saved applications</h2><div className="form-row" style={{ minWidth: 280 }}><div className="field" style={{ marginBottom: 0 }}><label htmlFor="tracker-filter">Status</label><select id="tracker-filter" value={filter} onChange={(event) => setFilter(event.target.value as 'all' | ApplicationStatus)}><option value="all">All statuses</option>{APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></div><div className="field" style={{ marginBottom: 0 }}><label htmlFor="tracker-search">Search</label><input id="tracker-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Company or role" /></div></div></div>
        {visible.length ? <div className="table-wrap"><table><thead><tr><th>Company / role</th><th>Status</th><th>Applied</th><th>Notes</th><th>Actions</th></tr></thead><tbody>{visible.map((record) => <tr key={record.id}><td><strong>{record.company}</strong><br />{record.role}{record.jobUrl ? <><br /><a href={record.jobUrl} target="_blank" rel="noreferrer">Open job posting</a></> : null}</td><td><select aria-label={`Status for ${record.company}`} value={record.status} onChange={(event) => changeStatus(record.id, event.target.value as ApplicationStatus)}>{APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></td><td>{formatDate(record.appliedAt)}</td><td>{record.notes || '—'}</td><td><div className="inline-actions"><button className="button button-secondary button-small" type="button" onClick={() => edit(record)}>Edit</button><button className="button button-danger button-small" type="button" onClick={() => remove(record.id)}>Delete</button></div></td></tr>)}</tbody></table></div> : <p className="small muted">No applications match this view yet.</p>}
      </section>
    </div>
  );
}
