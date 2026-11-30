'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus, Factory, Play, ChevronRight } from 'lucide-react';
import { getProductionRuns, createProductionRun, startProductionRun, getKitTypes, getLots } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';

/**
 * @typedef {Object} ProductionRun
 * @property {string} id
 * @property {string} run_number
 * @property {string} status
 * @property {string} [lot_id]
 * @property {string} [lot_name]
 * @property {string} [job_code]
 * @property {string} [client_name]
 * @property {string} [kit_type_id]
 * @property {string} [kit_type_code]
 * @property {number} moq
 * @property {number} completed_kits
 */
/**
 * @typedef {Object} KitType
 * @property {string} id
 * @property {string} code
 * @property {number} total_components
 * @property {string} [description]
 */
/**
 * @typedef {Object} Lot
 * @property {string} id
 * @property {string} name
 * @property {string} job_code
 * @property {string} [client_name]
 */
/**
 * @typedef {Object} RunForm
 * @property {string} lot_id
 * @property {string} kit_type_id
 * @property {number | string} moq
 * @property {string} notes
 */

const MOQ_OPTIONS = [5, 50, 100, 200];

const statusConfig = {
  DRAFT: { cls: 'badge-neutral', label: 'Draft' },
  READY: { cls: 'badge-primary', label: 'Ready' },
  IN_PROGRESS: { cls: 'badge-warning', label: 'In Progress' },
  COMPLETED: { cls: 'badge-success', label: 'Completed' },
  BLOCKED: { cls: 'badge-danger', label: 'Blocked' },
};

function ProductionRunsInner() {
  const params = useSearchParams();
  const lotIdParam = params.get('lot_id');
  const [runs, setRuns] = useState(/** @type {ProductionRun[]} */ ([]));
  const [kitTypes, setKitTypes] = useState(/** @type {KitType[]} */ ([]));
  const [lots, setLots] = useState(/** @type {Lot[]} */ ([]));
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(/** @type {RunForm} */ ({ lot_id: lotIdParam || '', kit_type_id: '', moq: 100, notes: '' }));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState(/** @type {Record<string,string>} */ ({}));
  const [starting, setStarting] = useState(/** @type {string | null} */ (null));
  const { addToast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([getProductionRuns(), getKitTypes(), getLots()])
      .then(/** @param {[ProductionRun[], KitType[], Lot[]]} arr */ ([r, k, l]) => { setRuns(r); setKitTypes(k); setLots(l); })
      .catch(/** @param {Error} e */ (e) => addToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const selectedKitType = kitTypes.find(k => k.id === form.kit_type_id);
  const selectedLot = lots.find(l => l.id === form.lot_id);

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!form.lot_id) e.lot_id = 'Select a lot.';
    if (!form.kit_type_id) e.kit_type_id = 'Select a kit type.';
    if (!form.moq || form.moq < 1) e.moq = 'MOQ must be at least 1.';
    if (Object.keys(e).length) { setErrors(e); return; }
    setSaving(true);
    try {
      await createProductionRun({ ...form, moq: Number(form.moq) });
      addToast('Production run created.', 'success');
      setShowForm(false);
      setForm({ lot_id: lotIdParam || '', kit_type_id: '', moq: 100, notes: '' });
      setErrors({});
      load();
    } catch (err) { addToast(err.message, 'error'); }
    finally { setSaving(false); }
  };

  const handleStart = async (id) => {
    setStarting(id);
    try {
      await startProductionRun(id);
      addToast('Production run started.', 'success');
      load();
    } catch (err) { addToast(err.message, 'error'); }
    finally { setStarting(null); }
  };

  const pct = (/** @type {ProductionRun} */ r) => r.moq ? Math.min(100, Math.round(r.completed_kits / r.moq * 100)) : 0;

  return (
    <div>
      <div className="page-header-row page-header">
        <div>
          <h1 className="page-title">Production Runs</h1>
          <p className="page-subtitle">Configure and manage kit assembly runs</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Run</button>
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => { setShowForm(false); setErrors({}); }}>
          <div className="modal" style={{ maxWidth: 640 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title">Create Production Run</div></div>
            <div className="modal-body">
              <form onSubmit={submit} id="create-run-form">
                <div className="form-group">
                  <label className="form-label">Lot <span className="required">*</span></label>
                  <select className={`select${errors.lot_id ? ' error' : ''}`} value={form.lot_id}
                    onChange={e => setForm(f => ({ ...f, lot_id: e.target.value }))}>
                    <option value="">Select lot…</option>
                    {lots.map(l => <option key={l.id} value={l.id}>{l.name} — {l.job_code}</option>)}
                  </select>
                  {selectedLot && <div className="form-hint">Client: {selectedLot.client_name}</div>}
                  {errors.lot_id && <div className="form-error">✕ {errors.lot_id}</div>}
                </div>

                <div className="form-group">
                  <label className="form-label">Kit Type <span className="required">*</span></label>
                  <select className={`select${errors.kit_type_id ? ' error' : ''}`} value={form.kit_type_id}
                    onChange={e => setForm(f => ({ ...f, kit_type_id: e.target.value }))}>
                    <option value="">Select kit type…</option>
                    {kitTypes.map(k => <option key={k.id} value={k.id}>{k.code} — {k.total_components} components</option>)}
                  </select>
                  {selectedKitType && (
                    <div className="form-hint">
                      {selectedKitType.code}: {selectedKitType.total_components} components per kit · {selectedKitType.description}
                    </div>
                  )}
                  {errors.kit_type_id && <div className="form-error">✕ {errors.kit_type_id}</div>}
                </div>

                <div className="form-group">
                  <label className="form-label">MOQ (Minimum Order Quantity) <span className="required">*</span></label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    {MOQ_OPTIONS.map(m => (
                      <button type="button" key={m}
                        className={`btn btn-sm ${form.moq === m ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setForm(f => ({ ...f, moq: m }))}>
                        {m} kits
                      </button>
                    ))}
                  </div>
                  <input type="number" className={`input${errors.moq ? ' error' : ''}`}
                    placeholder="Custom MOQ…" value={form.moq}
                    onChange={e => setForm(f => ({ ...f, moq: parseInt(e.target.value) || '' }))} min={1} />
                  {errors.moq && <div className="form-error">✕ {errors.moq}</div>}
                  <div className="form-hint">
                    {form.moq && selectedKitType
                      ? `${form.moq} kits × ${selectedKitType.total_components} components = ${(form.moq * selectedKitType.total_components).toLocaleString()} total QR records needed`
                      : 'Total QR records will be shown after selecting kit type.'}
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Notes <span className="optional">(Optional)</span></label>
                  <textarea className="textarea" rows={2} value={form.notes}
                    onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
                </div>
              </form>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => { setShowForm(false); setErrors({}); }}>Cancel</button>
              <button type="submit" form="create-run-form" className="btn btn-primary" disabled={saving}>{saving ? '◌ Creating…' : 'Create Run'}</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div>{[1,2].map(i => <div key={i} className="skeleton skeleton-card" style={{ marginBottom: 16 }} />)}</div>
      ) : runs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Factory size={28} /></div>
          <div className="empty-state-title">No Production Runs</div>
          <div className="empty-state-desc">Create a production run to start assembling kits.</div>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16}/> New Run</button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {runs.map(r => {
            const sc = statusConfig[r.status] || statusConfig.DRAFT;
            const p = pct(r);
            return (
              <div key={r.id} className="card">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <span className="font-mono" style={{ fontWeight: 700, fontSize: 17 }}>{r.run_number}</span>
                      <span className={`badge ${sc.cls}`}>{sc.label}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                      {r.client_name} › {r.job_code} › {r.lot_name} · Kit: <strong>{r.kit_type_code}</strong> · MOQ: <strong>{r.moq}</strong>
                    </div>
                    <div style={{ marginBottom: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>
                        <span>Progress</span><span>{r.completed_kits} / {r.moq} kits ({p}%)</span>
                      </div>
                      <div className="progress-bar"><div className={`progress-fill${p === 100 ? ' success' : ''}`} style={{ width: `${p}%` }} /></div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {(r.status === 'READY' || r.status === 'DRAFT') && (
                      <button className="btn btn-success btn-sm" onClick={() => handleStart(r.id)} disabled={starting === r.id}>
                        <Play size={13}/> {starting === r.id ? 'Starting…' : 'Start'}
                      </button>
                    )}
                    {r.status === 'IN_PROGRESS' && (
                      <Link href={`/scanner?run_id=${r.id}`} className="btn btn-primary btn-sm">
                        Open Scanner →
                      </Link>
                    )}
                    <Link href={`/kits?run_id=${r.id}`} className="btn btn-secondary btn-sm">Kits</Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ProductionRunsPage() {
  return (
    <Suspense fallback={<div className="skeleton skeleton-card" />}>
      <ProductionRunsInner />
    </Suspense>
  );
}
