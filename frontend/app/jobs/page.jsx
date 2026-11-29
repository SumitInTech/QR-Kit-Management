'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useCallback, Suspense, memo } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus, Briefcase, Layers } from 'lucide-react';
import { getJobs, createJob, getClients } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';

/**
 * @typedef {Object} Job
 * @property {string} id
 * @property {string} name
 * @property {string} code
 * @property {string} [description]
 * @property {string} [client_id]
 * @property {string} [client_name]
 */

/**
 * @typedef {Object} Client
 * @property {string} id
 * @property {string} name
 * @property {string} code
 */

/**
 * @typedef {Object} JobForm
 * @property {string} client_id
 * @property {string} name
 * @property {string} code
 * @property {string} description
 */

/**
 * @param {{ job: Job }} props
 */
const JobCard = memo(function JobCard({ job: j }) {
  return (
    <div key={j.id} className="card">
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>{j.client_name}</div>
      <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4, fontFamily: 'monospace' }}>{j.code}</div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>{j.name}</div>
      <Link href={`/lots?job_id=${j.id}`} className="btn btn-secondary btn-sm"><Layers size={13}/> Lots</Link>
    </div>
  );
});

function JobsInner() {
  const params = useSearchParams();
  const clientIdParam = params.get('client_id');
  /** @type {[Job[], Function]} */
  const [jobs, setJobs] = useState([]);
  /** @type {[Client[], Function]} */
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  /** @type {[JobForm, Function]} */
  const [form, setForm] = useState({ client_id: clientIdParam || '', name: '', code: '', description: '' });
  const [saving, setSaving] = useState(false);
  /** @type {[Record<string,string>, Function]} */
  const [errors, setErrors] = useState({});
  const { addToast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    return Promise.all([getJobs(clientIdParam || undefined), getClients()])
      .then(([j, c]) => { setJobs(j); setClients(c); })
      .catch(e => addToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [clientIdParam, addToast]);

  useEffect(() => { load(); }, [load]);

  /**
   * @param {import('react').FormEvent<HTMLFormElement>} ev
   */
  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!form.client_id) e.client_id = 'Select a client.';
    if (!form.name.trim()) e.name = 'Job name is required.';
    if (!form.code.trim()) e.code = 'Job code is required.';
    if (Object.keys(e).length) { setErrors(e); return; }
    setSaving(true);
    try {
      await createJob(form);
      addToast('Job created.', 'success');
      setShowForm(false);
      setForm({ client_id: clientIdParam || '', name: '', code: '', description: '' });
      setErrors({});
      load();
    } catch (err) { addToast(err.message, 'error'); }
    finally { setSaving(false); }
  };

  return (
    <div>
      <div className="page-header-row page-header">
        <div>
          <h1 className="page-title">Jobs</h1>
          <p className="page-subtitle">Manage production jobs per client</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Job</button>
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => { setShowForm(false); setErrors({}); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title">Create Job</div></div>
            <div className="modal-body">
              <form onSubmit={submit} id="create-job-form">
                <div className="form-group">
                  <label className="form-label">Client <span className="required">*</span></label>
                  <select className={`select${errors.client_id ? ' error' : ''}`} value={form.client_id}
                    onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}>
                    <option value="">Select client…</option>
                    {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  {errors.client_id && <div className="form-error">✕ {errors.client_id}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Job Name <span className="required">*</span></label>
                  <input className={`input${errors.name ? ' error' : ''}`} placeholder="e.g. Demo Production Job 2026"
                    autoFocus
                    value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                  {errors.name && <div className="form-error">✕ {errors.name}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Job Code <span className="required">*</span></label>
                  <input className={`input${errors.code ? ' error' : ''}`} placeholder="e.g. JOB-2026-001"
                    value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} />
                  {errors.code && <div className="form-error">✕ {errors.code}</div>}
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Description <span className="optional">(Optional)</span></label>
                  <textarea className="textarea" rows={2} value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
                </div>
              </form>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => { setShowForm(false); setErrors({}); }}>Cancel</button>
              <button type="submit" form="create-job-form" className="btn btn-primary" disabled={saving}>{saving ? '◌ Creating…' : 'Create Job'}</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid-3">{[1,2,3].map(i => <div key={i} className="skeleton skeleton-card" />)}</div>
      ) : jobs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Briefcase size={28} /></div>
          <div className="empty-state-title">No Jobs Yet</div>
          <div className="empty-state-desc">Create a job to start production planning.</div>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Job</button>
        </div>
      ) : (
        <div className="grid-3">
          {jobs.map(j => (
            <JobCard key={j.id} job={j} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function JobsPage() {
  return (
    <Suspense fallback={<div className="skeleton skeleton-card" />}>
      <JobsInner />
    </Suspense>
  );
}
