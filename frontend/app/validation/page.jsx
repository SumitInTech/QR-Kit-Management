'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { ShieldCheck, ChevronLeft, ChevronRight, Search, FileSpreadsheet, CheckCircle, AlertTriangle, XCircle, CircleDashed } from 'lucide-react';
import { getUploads, getValidationErrors, exportErrors } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';
import './validation.css';

const FILTERS = [
  { k: 'ALL', icon: null },
  { k: 'VALID', icon: CheckCircle },
  { k: 'DUPLICATE', icon: AlertTriangle },
  { k: 'EMPTY', icon: CircleDashed },
  { k: 'INVALID', icon: XCircle },
];

const TYPE_BADGE = { VALID: 'badge-success', DUPLICATE: 'badge-warning', DB_DUPLICATE: 'badge-warning', CROSS_DUPLICATE: 'badge-danger', EMPTY: 'badge-neutral', INVALID: 'badge-danger', STRUCTURAL: 'badge-danger' };

export default function ValidationPage() {
  const [uploads, setUploads] = useState([]);
  const [uploadId, setUploadId] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [rowsBusy, setRowsBusy] = useState(false);
  const { addToast } = useToast();
  const scrollRef = useRef(null);
  const searchTimer = useRef(null);

  const loadUploads = useCallback(() => {
    setLoading(true);
    return getUploads()
      .then((u) => {
        setUploads(u);
        if (u.length > 0) setUploadId(u[0].id);
      })
      .catch((e) => addToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [addToast]);

  useEffect(() => {
    loadUploads();
  }, [loadUploads]);

  const fetchRows = useCallback((p, f, s, sz) => {
    if (!uploadId) return;
    setRowsBusy(true);
    getValidationErrors(uploadId, f, p, sz, s)
      .then((d) => { setData(d); setPage(d.page); })
      .catch((e) => addToast(e.message, 'error'))
      .finally(() => setRowsBusy(false));
  }, [uploadId, addToast]);

  useEffect(() => { setPage(1); fetchRows(1, filter, search, size); }, [uploadId, filter, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSearch = (v) => {
    setSearch(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => { setPage(1); fetchRows(1, filter, v, size); }, 450);
  };

  const goto = (p) => { fetchRows(p, filter, search, size); if (scrollRef.current) scrollRef.current.scrollTop = 0; };
  const pickFilter = (f) => { setFilter(f); setPage(1); fetchRows(1, f, search, size); if (scrollRef.current) scrollRef.current.scrollTop = 0; };

  const selected = uploads.find(u => u.id === uploadId);
  const totalRows = selected?.total_rows ?? 0;
  const validN = selected?.valid_count ?? 0;
  const health = totalRows > 0 ? Math.round((validN / totalRows) * 100) : null;
  const clean = selected && (selected.duplicate_count || 0) + (selected.empty_count || 0) + (selected.invalid_count || 0) === 0;

  return (
    <div className="vl">
      {/* ── Hero ── */}
      <div className="vl-hero">
        <div className="iu-logo" style={{ background: 'linear-gradient(135deg,#16a34a,#065f46)', boxShadow: '0 4px 16px rgba(22,163,74,.35)' }}><ShieldCheck size={24} /></div>
        <div>
          <div className="eyebrow">Quality gate</div>
          <div className="iu-title">Validation Lab</div>
          <div className="iu-sub">Inspect any upload — duplicates, empty and invalid rows, live search</div>
        </div>
        <div className="spacer" />
        {uploads.length > 0 && (
          <select className="select vl-pick" value={uploadId} onChange={e => setUploadId(e.target.value)}>
            {uploads.map(u => (
              <option key={u.id} value={u.id}>{u.original_filename} · {u.status} · {u.valid_count}/{u.total_rows} valid</option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="skeleton skeleton-card" />
      ) : uploads.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><ShieldCheck size={28} /></div>
          <div className="empty-state-title">No Uploads Yet</div>
          <div className="empty-state-desc">Upload a file first, then inspect its validation results here.</div>
          <Link href="/uploads" className="btn btn-primary">Go to Uploads</Link>
        </div>
      ) : (
        <>
          {/* ── File health ── */}
          {selected && (
            <div className={`card vl-health ${clean ? 'ok' : 'warn'}`}>
              <div className="vl-health-l">
                <div className="iu-ring" style={{ width: 72, height: 72 }}>
                  <svg width="72" height="72" viewBox="0 0 84 84">
                    <circle cx="42" cy="42" r="35" fill="none" stroke="var(--border)" strokeWidth="9" />
                    <circle cx="42" cy="42" r="35" fill="none" stroke={clean ? 'var(--success)' : 'var(--warning)'} strokeWidth="9" strokeLinecap="round"
                      strokeDasharray={219.9} strokeDashoffset={health === null ? 219.9 : 219.9 - (219.9 * health) / 100}
                      transform="rotate(-90 42 42)" style={{ transition: 'stroke-dashoffset .5s' }} />
                  </svg>
                  <div className="iu-ring-c" style={{ color: 'var(--text)', textShadow: 'none', fontSize: 16 }}>{health === null ? '–' : `${health}%`}</div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="vl-fname" title={selected.original_filename}><FileSpreadsheet size={15} style={{ display: 'inline', verticalAlign: -2 }} /> {selected.original_filename}</div>
                  <div style={{ marginTop: 5, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="badge badge-neutral">{selected.status}</span>
                    {clean ? <span className="badge badge-success">Clean dataset</span> : <span className="badge badge-danger">Needs attention</span>}
                  </div>
                </div>
              </div>
              <div className="vl-tiles">
                <div className="vl-tile good"><b>{(selected.valid_count || 0).toLocaleString()}</b><span>Valid</span></div>
                <div className={`vl-tile${(selected.duplicate_count || 0) ? ' warnk' : ''}`}><b>{(selected.duplicate_count || 0).toLocaleString()}</b><span>Duplicate</span></div>
                <div className={`vl-tile${(selected.empty_count || 0) ? ' warnk' : ''}`}><b>{(selected.empty_count || 0).toLocaleString()}</b><span>Empty</span></div>
                <div className={`vl-tile${(selected.invalid_count || 0) ? ' bad' : ''}`}><b>{(selected.invalid_count || 0).toLocaleString()}</b><span>Invalid</span></div>
              </div>
            </div>
          )}

          {/* ── Inspector ── */}
          <div className="card vl-inspect">
            <div className="vl-bar">
              <div className="vl-filters">
                {FILTERS.map(({ k, icon: Ic }) => (
                  <button key={k} className={`vl-f${filter === k ? ' on' : ''}`} onClick={() => pickFilter(k)}>
                    {Ic && <Ic size={13} />}{k}
                  </button>
                ))}
              </div>
              <div className="vl-tools">
                <div className="iu-search" style={{ height: 36, minWidth: 170, maxWidth: 240 }}>
                  <Search size={14} color="var(--text-muted)" />
                  <input placeholder="Search QR… (auto)" value={search} onChange={e => onSearch(e.target.value)} />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 600 }}>
                  <select className="select" style={{ width: 'auto', height: 36, fontSize: 13 }} value={size} onChange={e => { setSize(Number(e.target.value)); setPage(1); fetchRows(1, filter, search, Number(e.target.value)); }}>
                    {[25, 50, 100].map(n => <option key={n} value={n}>{n} / page</option>)}
                  </select>
                </label>
                {uploadId && <a className="btn btn-ghost btn-sm" href={exportErrors(uploadId)} download>⬇ CSV</a>}
              </div>
            </div>

            <div ref={scrollRef} className="table-container vl-scroll">
              <table className="table">
                <thead><tr><th className="iu-rownum">Row</th><th>Sheet</th><th>QR Code</th><th style={{ width: 140 }}>Status</th><th>Message</th></tr></thead>
                <tbody>
                  {rowsBusy ? (
                    Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i}><td><div className="skeleton skeleton-text" style={{ width: 34 }} /></td><td><div className="skeleton skeleton-text" style={{ width: 60 }} /></td><td><div className="skeleton skeleton-text" /></td><td><div className="skeleton skeleton-text" style={{ width: 80 }} /></td><td><div className="skeleton skeleton-text" /></td></tr>
                    ))
                  ) : (data?.items || []).length === 0 ? (
                    <tr><td colSpan={5}><div className="iu-empty-rows"><CheckCircle size={26} color="var(--success)" style={{ margin: '0 auto 8px' }} />No {filter === 'ALL' ? '' : `${filter} `}records found{search ? ` for “${search}”` : ''}.</div></td></tr>
                  ) : (data.items.map((r, i) => (
                    <tr key={i}>
                      <td className="font-mono iu-rownum">{r.row_number ?? '—'}</td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: 12.5 }}>{r.sheet_name || '—'}</td>
                      <td className="font-mono iu-cell" title={r.qr_code || ''} style={{ cursor: 'default' }}>{r.qr_code || '—'}</td>
                      <td><span className={`badge ${TYPE_BADGE[r.error_type] || 'badge-neutral'}`}>{r.error_type}</span></td>
                      <td style={{ fontSize: 12.5, minWidth: 220 }}>{r.error_message || '—'}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
            {data && (
              <div className="vl-foot">
                <span>Page <b>{data.page}</b> of <b>{data.total_pages}</b> · {data.total.toLocaleString()} records</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-secondary btn-sm" disabled={page <= 1 || rowsBusy} onClick={() => goto(1)}>⇤</button>
                  <button className="btn btn-secondary btn-sm" disabled={page <= 1 || rowsBusy} onClick={() => goto(page - 1)}><ChevronLeft size={14} /></button>
                  <button className="btn btn-secondary btn-sm" disabled={page >= data.total_pages || rowsBusy} onClick={() => goto(page + 1)}><ChevronRight size={14} /></button>
                  <button className="btn btn-secondary btn-sm" disabled={page >= data.total_pages || rowsBusy} onClick={() => goto(data.total_pages)}>⇥</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
