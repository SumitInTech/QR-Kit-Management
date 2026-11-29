'use client';
import { useState, useEffect, useCallback, memo } from 'react';
import { Plus, Users, Briefcase, Layers } from 'lucide-react';
import { getClients, createClient } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';

/**
 * @typedef {Object} Client
 * @property {string} id
 * @property {string} name
 * @property {string} code
 * @property {string} [description]
 */

/**
 * @typedef {Object} ClientForm
 * @property {string} name
 * @property {string} code
 * @property {string} description
 */

/**
 * @param {{ client: Client }} props
 */
const ClientCard = memo(function ClientCard({ client: c }) {
  return (
    <div key={c.id} className="card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Users size={20} color="var(--primary)" />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{c.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{c.code}</div>
        </div>
      </div>
      {c.description && <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>{c.description}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Link href={`/jobs?client_id=${c.id}`} className="btn btn-secondary btn-sm"><Briefcase size={13}/> Jobs</Link>
      </div>
    </div>
  );
});

export default function ClientsPage() {
  /** @type {[Client[], Function]} */
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  /** @type {[ClientForm, Function]} */
  const [form, setForm] = useState({ name: '', code: '', description: '' });
  const [saving, setSaving] = useState(false);
  /** @type {[Record<string,string>, Function]} */
  const [errors, setErrors] = useState({});
  const { addToast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    return getClients().then(setClients).catch(e => addToast(e.message, 'error')).finally(() => setLoading(false));
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  /**
   * @returns {Record<string,string>}
   */
  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Client name is required.';
    if (!form.code.trim()) e.code = 'Client code is required.';
    return e;
  };

  /**
   * @param {import('react').FormEvent<HTMLFormElement>} ev
   */
  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setSaving(true);
    try {
      await createClient(form);
      addToast('Client created successfully.', 'success');
      setShowForm(false);
      setForm({ name: '', code: '', description: '' });
      setErrors({});
      load();
    } catch (err) {
      addToast(err.message, 'error');
    } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="page-header-row page-header">
        <div>
          <h1 className="page-title">Clients</h1>
          <p className="page-subtitle">Manage client accounts</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}>
          <Plus size={16} /> New Client
        </button>
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => { setShowForm(false); setErrors({}); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title">Create Client</div></div>
            <div className="modal-body">
              <form onSubmit={submit} id="create-client-form">
                <div className="form-group">
                  <label className="form-label">Client Name <span className="required">*</span></label>
                  <input className={`input${errors.name ? ' error' : ''}`} placeholder="e.g. GPay" value={form.name}
                    autoFocus
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                  {errors.name && <div className="form-error">✕ {errors.name}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Client Code <span className="required">*</span></label>
                  <input className={`input${errors.code ? ' error' : ''}`} placeholder="e.g. GPAY" value={form.code}
                    onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} />
                  {errors.code && <div className="form-error">✕ {errors.code}</div>}
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Description <span className="optional">(Optional)</span></label>
                  <textarea className="textarea" placeholder="Optional description" value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} />
                </div>
              </form>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => { setShowForm(false); setErrors({}); }}>Cancel</button>
              <button type="submit" form="create-client-form" className="btn btn-primary" disabled={saving}>
                {saving ? '◌ Creating…' : 'Create Client'}
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid-3">{[1,2,3].map(i => <div key={i} className="skeleton skeleton-card" />)}</div>
      ) : clients.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Users size={28} /></div>
          <div className="empty-state-title">No Clients Yet</div>
          <div className="empty-state-desc">Create your first client to get started.</div>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Client</button>
        </div>
      ) : (
        <div className="grid-3">
          {clients.map(c => (
            <ClientCard key={c.id} client={c} />
          ))}
        </div>
      )}
    </div>
  );
}
