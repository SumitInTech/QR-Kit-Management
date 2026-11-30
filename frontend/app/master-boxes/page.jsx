'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Boxes, ChevronLeft, ChevronRight, Eye, Download, FileText, FileSpreadsheet, X, Printer, ExternalLink } from 'lucide-react';
import { getMasterBoxes, getMasterBox, getMasterBoxKits } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import { printBoxLabel } from '@/utils/printLabel';

/**
 * @typedef {Object} MasterBox
 * @property {string} id
 * @property {string} box_number
 * @property {string} [run_number]
 * @property {string} [kit_type_code]
 * @property {string} [client_name]
 * @property {string} [job_code]
 * @property {string} [lot_name]
 * @property {number} [kit_count]
 * @property {string} [master_qr_code]
 * @property {string} [master_qr_image]
 * @property {string} status
 * @property {string} [created_at]
 */
/**
 * @typedef {Object} MasterBoxListData
 * @property {MasterBox[]} items
 * @property {number} page
 * @property {number} total_pages
 * @property {number} total
 */
/**
 * @typedef {Object} BoxKit
 * @property {string} id
 * @property {string} kit_number
 * @property {string} status
 * @property {number} total_consumed
 * @property {number} total_required
 * @property {string} [completed_at]
 */
/**
 * @typedef {Object} BoxKitsData
 * @property {BoxKit[]} kits
 */

export default function MasterBoxesPage() {
  const [data, setData] = useState(/** @type {MasterBoxListData | null} */ (null));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(/** @type {MasterBox | null} */ (null));
  const [kits, setKits] = useState(/** @type {BoxKitsData | null} */ (null));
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

  const boxRows = useCallback(() => ([
    ['Box Number', 'Run', 'Kit Type', 'Client', 'Lot', 'Kits', 'Master QR', 'Status', 'Created'],
    ...((data?.items || []).map((/** @type {MasterBox} */ b) => [b.box_number, b.run_number || '', b.kit_type_code || '', b.client_name || '', b.lot_name || '', String(b.kit_count ?? ''), b.master_qr_code || '', b.status, b.created_at || ''])),
  ]), [data]);

  const downloadCSV = useCallback(() => {
    const csv = boxRows().map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'master-boxes-report.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    setShowMenu(false);
  }, [boxRows]);

  const downloadPDF = useCallback(() => {
    const body = boxRows().slice(1).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('');
    const w = window.open('', '_blank', 'width=1000,height=900');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Master Boxes Report</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{font-size:22px;margin-bottom:4px}p{font-size:12px;color:#555;margin-bottom:16px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #333;padding:6px 8px;text-align:left}th{background:#eee;font-size:10px;text-transform:uppercase}</style></head><body><h1>Master Boxes Report</h1><p>Exported ${new Date().toLocaleString()} · ${data?.total ?? 0} boxes</p><table><thead><tr><th>Box</th><th>Run</th><th>Kit Type</th><th>Client</th><th>Lot</th><th>Kits</th><th>Master QR</th><th>Status</th><th>Created</th></tr></thead><tbody>${body}</tbody></table><script>window.onload=function(){window.print();};</script></body></html>`);
    w.document.close();
    setShowMenu(false);
  }, [boxRows, data]);

  const load = useCallback((/** @type {number} */ p = 1) => {
    setLoading(true);
    getMasterBoxes(p, 20).then(setData).catch(/** @param {Error} e */ (e) => addToast(e.message, 'error')).finally(() => setLoading(false));
  }, [addToast]);

  useEffect(() => { load(page); }, [page, load]);

  const openBox = async (/** @type {MasterBox} */ box) => {
    setSelected(box);
    try {
      const k = await getMasterBoxKits(box.id, 1, 100);
      setKits(k);
    } catch (err) { addToast(err.message, 'error'); }
  };

  return (
    <div>
      <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #0891b2' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ width: 46, height: 46, borderRadius: 14, background: '#0891b2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
            <Boxes size={22} />
          </span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 className="page-title" style={{ margin: 0 }}>Master Boxes</h1>
            <p className="page-subtitle" style={{ margin: '4px 0 0' }}>Created master boxes with QR codes · {(data?.total ?? 0).toLocaleString()} total</p>
          </div>
          <span className="badge badge-primary">{(data?.total ?? 0).toLocaleString()} boxes</span>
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

      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal" style={{ maxWidth: 680, width: 'calc(100% - 32px)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 40, height: 40, borderRadius: 10, background: '#0891b2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                <Boxes size={20} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="font-mono" style={{ fontWeight: 800, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.box_number}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Master box details</div>
              </div>
              <span className={`badge ${selected.status === 'READY' ? 'badge-success' : 'badge-neutral'}`}>{selected.status}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)} aria-label="Close"> <X size={16} /> </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, marginBottom: 12 }}>
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: 'var(--text-muted)', marginBottom: 4 }}>CLIENT / JOB / LOT</div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{selected.client_name || '—'} › {selected.job_code || '—'} › {selected.lot_name || '—'}</div>
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: 'var(--text-muted)', marginBottom: 4 }}>KIT TYPE / KITS</div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{selected.kit_type_code || '—'} · {selected.kit_count ?? 0} kits</div>
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: 'var(--text-muted)', marginBottom: 4 }}>MASTER QR</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="font-mono" style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.master_qr_code || '—'}</span>
                    {selected.master_qr_code && (
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        onClick={() => { try { navigator.clipboard.writeText(selected.master_qr_code); addToast('Master QR copied', 'success'); } catch (e) { addToast('Copy failed', 'error'); } }}
                      >
                        Copy
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: 'var(--text-muted)', marginBottom: 4 }}>CREATED</div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{selected.created_at ? new Date(selected.created_at).toLocaleString() : '—'}</div>
                </div>
              </div>

              {selected.master_qr_image && (
                <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 16, textAlign: 'center', marginBottom: 12, background: 'var(--surface)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: 'var(--text-muted)', marginBottom: 10 }}>MASTER QR CODE</div>
                  <img
                    src={`data:image/png;base64,${selected.master_qr_image}`}
                    alt="Master QR Code"
                    style={{ width: 170, height: 170, border: '1px solid var(--border)', borderRadius: 8, margin: '0 auto', display: 'block' }}
                  />
                  <div className="font-mono" style={{ marginTop: 10, fontWeight: 700, fontSize: 13 }}>{selected.master_qr_code}</div>
                </div>
              )}

              {kits && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Kits in this box</div>
                    <span className="badge badge-primary">{kits.kits?.length || 0} kits</span>
                  </div>
                  <div className="table-container">
                    <table className="table">
                      <thead><tr><th>Kit Number</th><th>Status</th><th>Components</th><th>Completed</th></tr></thead>
                      <tbody>
                        {(kits.kits || []).map((k) => (
                          <tr key={k.id}>
                            <td className="font-mono">{k.kit_number}</td>
                            <td><span className={`badge badge-${k.status === 'COMPLETED' ? 'success' : 'warning'}`}>{k.status}</span></td>
                            <td>{k.total_consumed}/{k.total_required}</td>
                            <td style={{ fontSize: 12 }}>{k.completed_at ? new Date(k.completed_at).toLocaleString() : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-secondary btn-sm" onClick={async () => {
                try {
                  const fresh = await getMasterBox(selected.id);
                  printBoxLabel(fresh, kits?.kits);
                } catch (err) { addToast(err.message, 'error'); }
              }}><Printer size={14} /> Print Master QR</button>
              <a className="btn btn-primary btn-sm" href={`/traceability?q=${encodeURIComponent(selected.box_number)}`}><ExternalLink size={14} /> Trace box</a>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div>{[1,2,3].map(i => <div key={i} className="skeleton skeleton-card" style={{ marginBottom: 12 }} />)}</div>
      ) : !data || data.total === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Boxes size={28} /></div>
          <div className="empty-state-title">No Master Boxes Yet</div>
          <div className="empty-state-desc">Master Boxes are created automatically when a production run reaches its MOQ.</div>
        </div>
      ) : (
        <>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Box Number</th><th>Run</th><th>Kit Type</th><th>Client / Lot</th>
                  <th>Kits</th><th>Master QR</th><th>Status</th><th>Created</th><th></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map(b => (
                  <tr key={b.id}>
                    <td className="font-mono" style={{ fontWeight: 700 }}>{b.box_number}</td>
                    <td className="font-mono text-sm">{b.run_number}</td>
                    <td><span className="badge badge-primary">{b.kit_type_code}</span></td>
                    <td style={{ fontSize: 12 }}>{b.client_name}<br /><span className="text-muted">{b.lot_name}</span></td>
                    <td style={{ fontWeight: 700 }}>{b.kit_count}</td>
                    <td className="font-mono text-sm">{b.master_qr_code}</td>
                    <td><span className={`badge ${b.status === 'READY' ? 'badge-success' : 'badge-neutral'}`}>{b.status}</span></td>
                    <td style={{ fontSize: 12 }}>{b.created_at ? new Date(b.created_at).toLocaleString() : '—'}</td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => openBox(b)}><Eye size={14}/> View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
            <span>Page {data.page} of {data.total_pages} · {data.total} boxes</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(p => p-1)}><ChevronLeft size={14}/></button>
              <button className="btn btn-secondary btn-sm" disabled={page >= data.total_pages} onClick={() => setPage(p => p+1)}><ChevronRight size={14}/></button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
