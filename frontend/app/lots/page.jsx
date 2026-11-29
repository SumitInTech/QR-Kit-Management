'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useCallback, Suspense, memo } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus, Layers, Upload as UploadIcon } from 'lucide-react';
import { getLots, createLot, getJobs } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';

/**
 * @typedef {Object} Lot
 * @property {string} id
 * @property {string} name
 * @property {string} [reference]
 * @property {string} [description]
 * @property {string} [job_id]
 * @property {string} [job_code]
 * @property {string} [client_name]
 */

/**
 * @typedef {Object} Job
 * @property {string} id
 * @property {string} code
 * @property {string} [client_name]
 */

/**
 * @typedef {Object} LotForm
 * @property {string} job_id
 * @property {string} name
 * @property {string} reference
 * @property {string} description
 */

/**
 * @param {{ lot: Lot }} props
 */
const LotCard = memo(function LotCard({ lot: l }) {
  return (
    <div key={l.id} className="card">
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{l.client_name} › {l.job_code}</div>
      <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4, fontFamily: 'monospace' }}>{l.name}</div>
      {l.reference && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12 }}>Ref: {l.reference}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Link href={`/uploads?lot_id=${l.id}`} className="btn btn-secondary btn-sm"><UploadIcon size={13}/> Upload</Link>
        <Link href={`/production-runs?lot_id=${l.id}`} className="btn btn-ghost btn-sm">Production</Link>
      </div>
    </div>
  );
});

function LotsInner() {
  const params = useSearchParams();
  const jobIdParam = params.get('job_id');
  /** @type {[Lot[], Function]} */
  const [lots, setLots] = useState([]);
  /** @type {[Job[], Function]} */
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  /** @type {[LotForm, Function]} */
  const [form, setForm] = useState({ job_id: jobIdParam || '', name: '', reference: '', description: '' });
  const [saving, setSaving] = useState(false);
  /** @type {[Record<string,string>, Function]} */
  const [errors, setErrors] = useState({});
  const { addToast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    return Promise.all([getLots(jobIdParam || undefined), getJobs()])
      .then(([l, j]) => { setLots(l); setJobs(j); })
      .catch(e => addToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [jobIdParam, addToast]);

  useEffect(() => { load(); }, [load]);

  /**
   * @param {import('react').FormEvent<HTMLFormElement>} ev
   */
  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!form.job_id) e.job_id = 'Select a job.';
    if (!form.name.trim()) e.name = 'Lot name is required.';
    if (Object.keys(e).length) { setErrors(e); return; }
    setSaving(true);
    try {
      await createLot(form);
      addToast('Lot created.', 'success');
      setShowForm(false);
      setForm({ job_id: jobIdParam || '', name: '', reference: '', description: '' });
      load();
    } catch (err) { addToast(err.message, 'error'); }
    finally { setSaving(false); }
  };

  const selectedJob = jobs.find(j => j.id === form.job_id);

  return (
    <div>
      <div className="page-header-row page-header">
        <div>
          <h1 className="page-title">Lots</h1>
          <p className="page-subtitle">Manage production lots per job</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Lot</button>
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => { setShowForm(false); setErrors({}); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title">Create Lot</div></div>
            <div className="modal-body">
              <form onSubmit={submit} id="create-lot-form">
                <div className="form-group">
                  <label className="form-label">Job <span className="required">*</span></label>
                  <select className={`select${errors.job_id ? ' error' : ''}`} value={form.job_id}
                    onChange={e => setForm(f => ({ ...f, job_id: e.target.value }))}>
                    <option value="">Select job…</option>
                    {jobs.map(j => <option key={j.id} value={j.id}>{j.code} — {j.client_name}</option>)}
                  </select>
                  {selectedJob && <div className="form-hint">Client: {selectedJob.client_name}</div>}
                  {errors.job_id && <div className="form-error">✕ {errors.job_id}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Lot Name <span className="required">*</span></label>
                  <input className={`input${errors.name ? ' error' : ''}`} placeholder="e.g. LOT-001"
                    autoFocus
                    value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                  {errors.name && <div className="form-error">✕ {errors.name}</div>}
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Reference <span className="optional">(Optional)</span></label>
                  <input className="input" placeholder="e.g. REF-2026-001" value={form.reference}
                    onChange={e => setForm(f => ({ ...f, reference: e.target.value }))} />
                </div>
              </form>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => { setShowForm(false); setErrors({}); }}>Cancel</button>
              <button type="submit" form="create-lot-form" className="btn btn-primary" disabled={saving}>{saving ? '◌ Creating…' : 'Create Lot'}</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid-3">{[1,2,3].map(i => <div key={i} className="skeleton skeleton-card" />)}</div>
      ) : lots.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Layers size={28} /></div>
          <div className="empty-state-title">No Lots Yet</div>
          <div className="empty-state-desc">Create a lot to begin uploading production data.</div>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Lot</button>
        </div>
      ) : (
        <div className="grid-3">
          {lots.map(l => (
            <LotCard key={l.id} lot={l} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function LotsPage() {
  return (
    <Suspense fallback={<div className="skeleton skeleton-card" />}>
      <LotsInner />
    </Suspense>
  );
}
