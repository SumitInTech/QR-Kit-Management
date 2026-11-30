'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { Package, ChevronLeft, ChevronRight, Eye, Download, FileText, FileSpreadsheet, X, Printer } from 'lucide-react';
import { getKits, getKit, getProductionRuns } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import { printKitLabel } from '@/utils/printLabel';
import Link from 'next/link';

/**
 * @typedef {Object} KitRow
 * @property {string} id
 * @property {string} kit_number
 * @property {string} [run_number]
 * @property {string} status
 * @property {number} total_consumed
 * @property {number} total_required
 * @property {string} [master_box_number]
 * @property {string} [completed_at]
 */
/**
 * @typedef {Object} KitListData
 * @property {KitRow[]} items
 * @property {number} page
 * @property {number} total_pages
 * @property {number} total
 */
/**
 * @typedef {Object} KitComponent
 * @property {string} id
 * @property {string} component_type_name
 * @property {string} [qr_code]
 * @property {string} [scanned_at]
 */
/**
 * @typedef {Object} KitDetail
 * @property {string} id
 * @property {string} kit_number
 * @property {string} status
 * @property {number} total_consumed
 * @property {number} total_required
 * @property {string} [master_box_number]
 * @property {string} [kit_qr_code]
 * @property {string} [kit_qr_image]
 * @property {KitComponent[]} [components]
 */
/**
 * @typedef {Object} ProductionRun
 * @property {string} id
 * @property {string} run_number
 */

function KitsInner() {
  const params = useSearchParams();
  const runIdParam = params.get('run_id') || '';
  const [runId, setRunId] = useState(runIdParam);
  const [status, setStatus] = useState('');
  const [runs, setRuns] = useState(/** @type {ProductionRun[]} */ ([]));
  const [data, setData] = useState(/** @type {KitListData | null} */ (null));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(/** @type {KitDetail | null} */ (null));
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const { addToast } = useToast();

  useEffect(() => {
    if (!showMenu) return;
    const close = (/** @type {MouseEvent} */ e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [showMenu]);

  const kitRows = useCallback(() => ([
    ['Kit Number', 'Run', 'Status', 'Consumed', 'Required', 'Master Box', 'Completed At'],
    ...((data?.items || []).map((/** @type {KitRow} */ k) => [k.kit_number, k.run_number || '', k.status, String(k.total_consumed), String(k.total_required), k.master_box_number || '', k.completed_at || ''])),
  ]), [data]);

  const downloadCSV = useCallback(() => {
    const csv = kitRows().map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kits-report.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    setShowMenu(false);
  }, [kitRows]);

  const downloadPDF = useCallback(() => {
    const body = kitRows().slice(1).map((r) => `<tr>${r.map((c, i) => `<td${i > 2 ? ' style="text-align:right"' : ''}>${c}</td>`).join('')}</tr>`).join('');
    const w = window.open('', '_blank', 'width=900,height=900');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Kits Report</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{font-size:22px;margin-bottom:4px}p{font-size:12px;color:#555;margin-bottom:16px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #333;padding:6px 8px;text-align:left}th{background:#eee;font-size:11px;text-transform:uppercase}</style></head><body><h1>Kits Report</h1><p>Exported ${new Date().toLocaleString()} · ${data?.total ?? 0} kits</p><table><thead><tr><th>Kit</th><th>Run</th><th>Status</th><th>Consumed</th><th>Required</th><th>Box</th><th>Completed</th></tr></thead><tbody>${body}</tbody></table><script>window.onload=function(){window.print();};</script></body></html>`);
    w.document.close();
    setShowMenu(false);
  }, [kitRows, data]);

  const loadRuns = useCallback(() => {
    return getProductionRuns().then(setRuns).catch(() => {});
  }, []);

  useEffect(() => { loadRuns(); }, [loadRuns]);

  const load = useCallback((/** @type {number} */ p = 1) => {
    setLoading(true);
    getKits(runId || undefined, status || undefined, p, 20)
      .then(setData)
      .catch(/** @param {Error} e */ (e) => addToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [runId, status, addToast]);

  useEffect(() => { load(1); setPage(1); }, [load]);

  const openKit = async (/** @type {KitRow} */ k) => {
    try {
      const detail = await getKit(k.id);
      setSelected(detail);
    } catch (err) { addToast(err.message, 'error'); }
  };

  const completedCount = (data?.items || []).filter((/** @type {KitRow} */ k) => k.status === 'COMPLETED').length;
  return (
    <div>
      <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #7c3aed' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ width: 46, height: 46, borderRadius: 14, background: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
            <Package size={22} />
          </span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 className="page-title" style={{ margin: 0 }}>Kits</h1>
            <p className="page-subtitle" style={{ margin: '4px 0 0' }}>Assembled kits across production runs · {(data?.total ?? 0).toLocaleString()} total · {completedCount} completed on page</p>
          </div>
          <span className="badge badge-primary">{(data?.total ?? 0).toLocaleString()} kits</span>
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button className="btn btn-primary btn-sm" onClick={() => setShowMenu((s) => !s)} disabled={!data?.items?.length}><Download size={14} /> Download</button>
            {showMenu && (
              <div style={{ position: 'absolute', right: 0, top: 40, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: 'var(--shadow-lg)', minWidth: 190, overflow: 'hidden', zIndex: 20 }}>
                <button onClick={downloadCSV} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '11px 14px', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none', textAlign: 'left' }}>
                  <FileSpreadsheet size={16} color="var(--success)" /> Download CSV
                </button>
                <button onClick={downloadPDF} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '11px 14px', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none', textAlign: 'left' }}>
                  <FileText size={16} color="var(--danger)" /> Download PDF
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ minWidth: 220, marginBottom: 0, flex: 1 }}>
            <label className="form-label">Production Run</label>
            <select className="select" value={runId} onChange={e => setRunId(e.target.value)}>
              <option value="">All runs</option>
              {runs.map(r => <option key={r.id} value={r.id}>{r.run_number}</option>)}
            </select>
          </div>
          <div className="form-group" style={{ minWidth: 180, marginBottom: 0, flex: 1 }}>
            <label className="form-label">Status</label>
            <select className="select" value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </div>
          {(runId || status) && <button className="btn btn-ghost btn-sm" onClick={() => { setRunId(''); setStatus(''); }}>Clear filters</button>}
        </div>
      </div>

      {selected && (() => {
        const pct = selected.total_required > 0 ? Math.min(100, Math.round((selected.total_consumed / selected.total_required) * 100)) : 0;
        return (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal" style={{ maxWidth: 640, width: 'calc(100% - 32px)' }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Kit ${selected.kit_number}`}>
            <div className="modal-header" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 40, height: 40, borderRadius: 10, background: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                <Package size={19} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="font-mono" style={{ fontWeight: 800, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.kit_number}</div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <span className={`badge badge-${selected.status === 'COMPLETED' ? 'success' : 'warning'}`}>{selected.status}</span>
                  {selected.master_box_number && <span className="badge badge-primary">{selected.master_box_number}</span>}
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)} aria-label="Close" style={{ padding: 8 }}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {selected.kit_qr_code && (
                <div style={{ border: '1px solid var(--border)', background: 'var(--bg)', borderRadius: 12, padding: 14, marginBottom: 14, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                  {selected.kit_qr_image && (
                    <img
                      src={`data:image/png;base64,${selected.kit_qr_image}`}
                      alt={`QR for ${selected.kit_number}`}
                      width={150}
                      height={150}
                      style={{ width: 150, height: 150, border: '1px solid var(--border)', borderRadius: 8, background: '#fff', flexShrink: 0 }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--text-muted)' }}>KIT QR CODE</div>
                    <div className="font-mono" style={{ fontWeight: 700, margin: '6px 0 12px', overflowWrap: 'anywhere' }}>{selected.kit_qr_code}</div>
                    <button className="btn btn-secondary btn-sm" onClick={() => printKitLabel(selected)}><Printer size={14} /> Print</button>
                  </div>
                </div>
              )}
              <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
                  <span>Progress</span>
                  <span>{selected.total_consumed}/{selected.total_required} · {pct}%</span>
                </div>
                <div style={{ height: 8, borderRadius: 999, background: 'var(--border)', marginTop: 8, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: '#7c3aed' }} />
                </div>
              </div>
              <div className="table-container" style={{ border: '1px solid var(--border)', borderRadius: 12 }}>
                <table className="table">
                  <thead><tr><th>Component</th><th>QR Code</th><th>Scanned At</th></tr></thead>
                  <tbody>
                    {(selected.components || []).map(c => {
                      const done = Boolean(c.scanned_at || c.qr_code);
                      return (
                      <tr key={c.id}>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: done ? 'var(--success)' : 'var(--text-muted)', flexShrink: 0 }} />
                            {c.component_type_name}
                          </span>
                        </td>
                        <td className="font-mono">{c.qr_code || '—'}</td>
                        <td style={{ fontSize: 12 }}>{c.scanned_at ? new Date(c.scanned_at).toLocaleString() : '—'}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => printKitLabel(selected)}><Printer size={14} /> Print Kit Label</button>
              <Link href={`/traceability?q=${encodeURIComponent(selected.kit_number)}`} className="btn btn-primary">Trace</Link>
              <button className="btn btn-ghost" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
        );
      })()}

      {loading ? (
        <div>{[1,2,3].map(i => <div key={i} className="skeleton skeleton-card" style={{ marginBottom: 12 }} />)}</div>
      ) : !data || data.total === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Package size={28} /></div>
          <div className="empty-state-title">No Kits Yet</div>
          <div className="empty-state-desc">Kits appear here once operators start scanning components.</div>
          <Link href="/scanner" className="btn btn-primary">Open Scanner</Link>
        </div>
      ) : (
        <>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Kit Number</th><th>Run</th><th>Status</th><th>Progress</th><th>Master Box</th><th>Completed</th><th></th></tr>
              </thead>
              <tbody>
                {data.items.map(k => (
                  <tr key={k.id}>
                    <td className="font-mono" style={{ fontWeight: 700 }}>{k.kit_number}</td>
                    <td className="font-mono text-sm">{k.run_number}</td>
                    <td><span className={`badge badge-${k.status === 'COMPLETED' ? 'success' : 'warning'}`}>{k.status}</span></td>
                    <td style={{ fontWeight: 700 }}>{k.total_consumed}/{k.total_required}</td>
                    <td className="font-mono text-sm">{k.master_box_number || '—'}</td>
                    <td style={{ fontSize: 12 }}>{k.completed_at ? new Date(k.completed_at).toLocaleString() : '—'}</td>
                    <td><button className="btn btn-ghost btn-sm" onClick={() => openKit(k)}><Eye size={14}/> View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
            <span>Page {data.page} of {data.total_pages} · {data.total} kits</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => { const p = page-1; setPage(p); load(p); }}><ChevronLeft size={14}/></button>
              <button className="btn btn-secondary btn-sm" disabled={page >= data.total_pages} onClick={() => { const p = page+1; setPage(p); load(p); }}><ChevronRight size={14}/></button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function KitsPage() {
  return (
    <Suspense fallback={<div className="skeleton skeleton-card" />}>
      <KitsInner />
    </Suspense>
  );
}
