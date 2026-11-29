'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useCallback, Suspense, useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import './workspace.css';
import {
  UploadCloud, FileSpreadsheet, CheckCircle, XCircle, AlertTriangle, Plus, Search,
  RefreshCw, Trash2, Eye, ShieldCheck, Package, QrCode, Star, Flag, Layers, ArrowRight, Database,
} from 'lucide-react';
import { getLots, getComponents, createComponent, deleteComponent, uploadFile, validateUpload, validateAll, registerUpload, replaceUpload, removeUpload, getWorkspaceSummary, getUpload, getValidationErrors, exportErrors, previewSheet, getFileInfo } from '@/services/api';
import { useToast } from '@/components/ui/Toast';

const STATUSES = { VALID: 'badge-success', REGISTERED: 'badge-success', INVALID: 'badge-danger', PENDING: 'badge-neutral', VALIDATING: 'badge-primary', ARCHIVED: 'badge-neutral', REPLACED: 'badge-warning' };

/** Pick a glyph per component family */
const compIcon = (name) => {
  const n = (name || '').toUpperCase();
  if (n.includes('REVIEW') || n.includes('STAR')) return Star;
  if (n.includes('FLAG') || n.includes('FLAP')) return Flag;
  if (n.includes('STANDEE')) return Layers;
  if (n.includes('POCKET')) return Package;
  if (n.includes('QR') || n.includes('STICKER')) return QrCode;
  return Database;
};

function AddModal({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [desc, setDesc] = useState('');
  const [hasQr, setHasQr] = useState(true);
  const [reqUpi, setReqUpi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const { addToast } = useToast();
  if (!open) return null;
  const submit = async () => {
    if (!name.trim()) { setErr('Component name is required.'); return; }
    setBusy(true); setErr('');
    try {
      const c = await createComponent({ component_name: name.trim(), component_code: code.trim() || name.trim(), description: desc, has_qr_data: hasQr, requires_upi: hasQr && reqUpi });
      addToast(`Component ${c.component_name} created. Upload slot added.`, 'success');
      onCreated(c); onClose();
      setName(''); setCode(''); setDesc('');
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="modalOv" onClick={onClose}>
      <div className="modalBox" onClick={e => e.stopPropagation()} role="dialog" aria-label="Add component">
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div><div className="card-title">Add New Component</div><div className="card-subtitle">Creates a new upload slot instantly — no code changes</div></div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div style={{ padding: 20, display: 'grid', gap: 14 }}>
          <div className="form-group" style={{ margin: 0 }}><label className="form-label">Component Name *</label><input className="input" value={name} onChange={e => { setName(e.target.value); setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]+/gi, '_')); }} placeholder="Flag" /></div>
          <div className="form-group" style={{ margin: 0 }}><label className="form-label">Component Code *</label><input className="input" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="FLAG" /><div className="form-hint">Unique, A-Z / 0-9 / underscore.</div></div>
          <div className="form-group" style={{ margin: 0 }}><label className="form-label">Description <span className="optional">Optional</span></label><textarea className="textarea" value={desc} onChange={e => setDesc(e.target.value)} rows={2} /></div>
          <div><label className="form-label">Does this component contain QR data?</label><div style={{ display: 'flex', gap: 16 }}><label><input type="radio" checked={hasQr} onChange={() => setHasQr(true)} /> Yes</label><label><input type="radio" checked={!hasQr} onChange={() => { setHasQr(false); setReqUpi(false); }} /> No</label></div></div>
          {hasQr && <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={reqUpi} onChange={e => setReqUpi(e.target.checked)} /> Require UPI ID column for this component</label>}
          {err && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{err}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? '◌ Creating…' : 'Create Component'}</button></div>
        </div>
      </div>
    </div>
  );
}

const ERR_BADGE = { DUPLICATE: 'badge-warning', DB_DUPLICATE: 'badge-warning', CROSS_DUPLICATE: 'badge-danger', EMPTY: 'badge-neutral', INVALID: 'badge-danger', VALID: 'badge-success', STRUCTURAL: 'badge-danger' };

function ErrorsModal({ upload, onClose }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef(null);
  const load = useCallback(async (f, p, s) => {
    if (!upload) return;
    setLoading(true);
    try {
      const r = await getValidationErrors(upload.id, f, p, 50, s);
      setItems(r.items); setPage(r.page); setPages(r.total_pages); setTotal(r.total);
    } catch {}
    finally { setLoading(false); }
  }, [upload]);
  useEffect(() => { load('ALL', 1, ''); }, [load]);
  if (!upload) return null;
  const goto = (p) => { load(filter, p, search); if (scrollRef.current) scrollRef.current.scrollTop = 0; };
  // True issue counts come from the slot summary (ALL total includes valid rows).
  const issues = (upload.errors ?? 0) + (upload.duplicates ?? 0) + (upload.cross ?? 0);
  const bad = issues > 0;
  return (
    <div className="modalOv" onClick={onClose}>
      <div className="modalBox wide iu-view" onClick={e => e.stopPropagation()}>
        <div className="iu-view-h">
          <span className="iu-fileic" style={{ color: bad ? 'var(--danger)' : 'var(--success)' }}>
            {bad ? <XCircle size={18} /> : <ShieldCheck size={18} />}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="card-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{upload.filename}</div>
            <div className="card-subtitle">
              {loading ? 'Inspecting records…' : bad
                ? `${(upload.records ?? total).toLocaleString()} records · ${issues.toLocaleString()} need attention`
                : `${(upload.records ?? total).toLocaleString()} records · zero issues — dataset is clean`}
            </div>
          </div>
          {!loading && bad && <span className="badge badge-danger">{issues.toLocaleString()} issues</span>}
          {!loading && !bad && <span className="badge badge-success">Clean</span>}
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>
        <div className="iu-view-bar">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['ALL', 'VALID', 'DUPLICATE', 'EMPTY', 'INVALID', 'CROSS_DUPLICATE'].map(f => (
              <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setFilter(f); load(f, 1, search); if (scrollRef.current) scrollRef.current.scrollTop = 0; }}>
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="iu-search" style={{ height: 34, minWidth: 160, maxWidth: 220 }}><Search size={14} color="var(--text-muted)" /><input placeholder="Search QR…" value={search} onChange={e => { setSearch(e.target.value); load(filter, 1, e.target.value); }} /></div>
            <a className="btn btn-ghost btn-sm" href={exportErrors(upload.id)} download>⬇ CSV</a>
          </div>
        </div>
        <div ref={scrollRef} className="table-container iu-view-scroll" style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none' }}>
          <table className="table errTable">
            <thead><tr><th className="iu-rownum">Row</th><th style={{ width: 150 }}>Type</th><th>Value</th><th>Problem</th></tr></thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}><td><div className="skeleton skeleton-text" style={{ width: 34 }} /></td><td><div className="skeleton skeleton-text" style={{ width: 90 }} /></td><td><div className="skeleton skeleton-text" /></td><td><div className="skeleton skeleton-text" /></td></tr>
                ))
              ) : items.length === 0 ? (
                <tr><td colSpan={4}><div className="iu-empty-rows"><CheckCircle size={26} color="var(--success)" style={{ margin: '0 auto 8px' }} />{filter === 'ALL' ? 'No issues found — this dataset is clean.' : `No ${filter.replace('_', ' ')} records. Try another filter.`}</div></td></tr>
              ) : items.map((e, i) => (
                <tr key={i}>
                  <td className="font-mono iu-rownum">{e.row_number || '—'}</td>
                  <td><span className={`badge ${ERR_BADGE[e.error_type] || 'badge-neutral'}`}>{(e.error_type || '').replace('_', ' ')}</span></td>
                  <td className="font-mono iu-cell" title={e.qr_code || e.upi_id || ''} style={{ cursor: 'default' }}>{e.qr_code || e.upi_id || '—'}</td>
                  <td style={{ minWidth: 220 }}>{e.error_message || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="iu-view-f">
          <span>Page <b>{page}</b> of <b>{pages}</b> · {total.toLocaleString()} records</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => goto(1)}>⇤</button>
            <button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => goto(page - 1)}>← Prev</button>
            <button className="btn btn-secondary btn-sm" disabled={page >= pages || loading} onClick={() => goto(page + 1)}>Next →</button>
            <button className="btn btn-secondary btn-sm" disabled={page >= pages || loading} onClick={() => goto(pages)}>⇥</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DataModal({ upload, onClose }) {
  const { addToast } = useToast();
  const scrollRef = useRef(null);
  const [info, setInfo] = useState(null);
  const [sheet, setSheet] = useState('Sheet1');
  const [rows, setRows] = useState([]);
  const [headers, setHeaders] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [size, setSize] = useState(50);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!upload) return;
    setLoading(true);
    getFileInfo(upload.id).then(i => { setInfo(i); setSheet(i.sheets[0]); setPage(1); }).catch(() => setLoading(false));
  }, [upload]);
  useEffect(() => {
    if (!upload || !sheet) return;
    let live = true;
    setLoading(true);
    previewSheet(upload.id, sheet, page, size)
      .then(p => { if (!live) return; setRows(p.rows); setHeaders(p.headers); setPages(p.total_pages); setTotal(p.total_rows); })
      .catch(() => {})
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [upload, sheet, page, size]);
  if (!upload) return null;
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const gotoPage = (p) => { setPage(p); if (scrollRef.current) scrollRef.current.scrollTop = 0; };
  const copyCell = async (v) => {
    if (!v) return;
    try { await navigator.clipboard.writeText(String(v)); addToast('Cell value copied.', 'success'); }
    catch { addToast('Copy failed.', 'error'); }
  };
  return (
    <div className="modalOv" onClick={onClose}>
      <div className="modalBox wide iu-view" onClick={e => e.stopPropagation()}>
        <div className="iu-view-h">
          <span className="iu-fileic"><FileSpreadsheet size={18} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="card-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{upload.filename}</div>
            <div className="card-subtitle">{total > 0 ? `${total.toLocaleString()} rows` : `${upload.records} records`} · {sheet} · showing {from.toLocaleString()}–{to.toLocaleString()}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>
        <div className="iu-view-bar">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(info?.sheets || [sheet]).map(s => <button key={s} className={`btn btn-sm ${sheet === s ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setSheet(s); setPage(1); if (scrollRef.current) scrollRef.current.scrollTop = 0; }}>{s}</button>)}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 600 }}>
            Rows
            <select className="select" style={{ width: 'auto', height: 34, fontSize: 13 }} value={size} onChange={e => { setSize(Number(e.target.value)); setPage(1); if (scrollRef.current) scrollRef.current.scrollTop = 0; }}>
              {[25, 50, 100].map(n => <option key={n} value={n}>{n} / page</option>)}
            </select>
          </label>
        </div>
        <div ref={scrollRef} className="table-container iu-view-scroll" style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none' }}>
          <table className="table">
            <thead><tr><th className="iu-rownum">#</th>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>{[<td key="n"><div className="skeleton skeleton-text" style={{ width: 34 }} /></td>, ...headers.map(h => <td key={h}><div className="skeleton skeleton-text" /></td>)]}</tr>
                ))
              ) : rows.length === 0 ? (
                <tr><td colSpan={headers.length + 1}><div className="iu-empty-rows">No rows on this page.<br />Try another sheet or page.</div></td></tr>
              ) : rows.map(r => (
                <tr key={r.row_number}>
                  <td className="font-mono iu-rownum">{r.row_number}</td>
                  {headers.map(h => (
                    <td key={h} className="iu-cell" title={r.data[h] ? `${r.data[h]} (click to copy)` : 'empty'} onClick={() => copyCell(r.data[h])}>
                      {r.data[h] || <i style={{ color: 'var(--text-muted)' }}>empty</i>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="iu-view-f">
          <span>Page <b>{page}</b> of <b>{pages}</b> · {total.toLocaleString()} rows · <span title="Parsed once, pages served from memory">⚡ fast paging</span></span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => gotoPage(1)}>⇤</button>
            <button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => gotoPage(page - 1)}>← Prev</button>
            <button className="btn btn-secondary btn-sm" disabled={page >= pages || loading} onClick={() => gotoPage(page + 1)}>Next →</button>
            <button className="btn btn-secondary btn-sm" disabled={page >= pages || loading} onClick={() => gotoPage(pages)}>⇥</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SlotCard({ slot, lotId, onChange, onErrors, onData }) {
  const { addToast } = useToast();
  const c = slot.component, u = slot.upload;
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const pick = async (f, isReplace) => {
    if (!f) return;
    if (!lotId) { addToast('Select a lot first.', 'error'); return; }
    const ext = '.' + (f.name.split('.').pop() || '').toLowerCase();
    if (!['.xlsx', '.xls', '.csv'].includes(ext)) { addToast(`Unsupported File. ${ext} cannot be uploaded. Supported: XLSX, XLS, CSV`, 'error'); return; }
    setBusy(true);
    try {
      let up;
      if (isReplace && u) up = await replaceUpload(u.id, f, e => setPct(Math.round((e.loaded / (e.total || 1)) * 100)));
      else up = await uploadFile(lotId, f, e => setPct(Math.round((e.loaded / (e.total || 1)) * 100)), c.id);
      addToast('File uploaded. Validation running in background…', 'success');
      await validateUpload(up.id);
      // Poll until background validation finishes — no more socket hang up
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 3000));
        try {
          const cur = await getUpload(up.id);
          if (cur.status !== 'VALIDATING' && cur.status !== 'PENDING' && cur.status !== 'PROCESSING') {
            const errs = (cur.duplicate_count || 0) + (cur.invalid_count || 0) + (cur.cross_conflicts || 0);
            addToast(errs ? `${errs} issues found — review errors.` : 'File valid and ready.', errs ? 'error' : 'success');
            break;
          }
          if (i === 59) addToast('Still validating large file — refresh in a minute.', 'error');
        } catch { break; }
      }
      onChange();
    } catch (e) { addToast(e.message, 'error'); }
    finally { setBusy(false); setPct(0); }
  };
  const act = async (fn, msg) => {
    setBusy(true);
    try { await fn(); addToast(msg, 'success'); onChange(); }
    catch (e) { addToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const tone = !u ? 'empty' : (u.status === 'VALID' || u.status === 'REGISTERED') ? 'ok' : u.status === 'INVALID' ? 'bad' : 'work';
  const Icon = compIcon(c.name);
  const records = u?.records ?? 0;
  const quality = records > 0 ? Math.round(((u.valid ?? 0) / records) * 100) : null;
  const steps = [
    { label: 'Uploaded', on: !!u },
    { label: 'Validated', on: u?.status === 'VALID' || u?.status === 'REGISTERED' },
    { label: 'Registered', on: u?.status === 'REGISTERED' },
  ];

  return (
    <div className={`card iu-card iu-${tone}`}>
      <div className="iu-top">
        <span className="iu-ic"><Icon size={19} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="iu-name">{c.name}</div>
          <div className="iu-sub">{c.requires_upi ? 'UPI ID required' : 'QR dataset'} · {c.is_system ? 'System slot' : 'Custom slot'}</div>
        </div>
        <span className={`badge ${c.is_system ? 'badge-primary' : 'badge-neutral'}`}>{c.is_system ? 'SYSTEM' : 'CUSTOM'}</span>
      </div>

      {/* pipeline stepper */}
      <div className="iu-steps">
        {steps.map((s, i) => (
          <div key={s.label} className="iu-step">
            <span className={`iu-sdot${s.on ? ' on' : ''}`}>{s.on ? '✓' : i + 1}</span>
            <span className={`iu-slab${s.on ? ' on' : ''}`}>{s.label}</span>
            {i < steps.length - 1 && <span className={`iu-sline${steps[i + 1].on ? ' on' : ''}`} />}
          </div>
        ))}
      </div>

      {!u ? (
        <label
          className={`iu-drop${drag ? ' over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0], false); }}
        >
          <UploadCloud size={26} className="iu-drop-ic" />
          <div style={{ fontWeight: 800 }}>{drag ? 'Drop to upload' : 'Drag & drop Excel / CSV'}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '4px 0 10px' }}>or <span className="btn btn-secondary btn-sm">Browse files</span></div>
          <div className="iu-fmts"><span>XLSX</span><span>XLS</span><span>CSV</span></div>
          <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={e => pick(e.target.files[0], false)} />
          {!lotId && <div style={{ fontSize: 12, color: 'var(--warning)', marginTop: 8 }}>Select a lot above first</div>}
        </label>
      ) : (
        <div className="iu-file">
          <div className="iu-filerow">
            <span className="iu-fileic"><FileSpreadsheet size={17} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="iu-fname" title={u.filename}>{u.filename}</div>
              <div className="iu-fmeta">{records.toLocaleString()} records{quality !== null && ` · ${quality}% valid`}</div>
            </div>
            <span className={`badge ${STATUSES[u.status] || 'badge-neutral'}`}>{u.status.replace('_', ' ')}</span>
          </div>
          {quality !== null && (
            <div className="progress-bar" style={{ marginTop: 10 }}>
              <div className={`progress-fill ${quality === 100 ? 'success' : quality >= 90 ? '' : 'danger'}`} style={{ width: `${quality}%` }} />
            </div>
          )}
          {(u.errors > 0 || u.duplicates > 0 || u.cross > 0) && (
            <div className="iu-issues">
              {u.errors > 0 && <span className="badge badge-danger"><XCircle size={11} /> {u.errors} errors</span>}
              {u.duplicates > 0 && <span className="badge badge-warning"><AlertTriangle size={11} /> {u.duplicates} dup</span>}
              {u.cross > 0 && <span className="badge badge-danger"><AlertTriangle size={11} /> {u.cross} cross-file</span>}
              {u.errors === 0 && u.duplicates === 0 && u.cross === 0 && <span className="badge badge-success"><CheckCircle size={11} /> Clean</span>}
            </div>
          )}
          {u.errors === 0 && u.duplicates === 0 && u.cross === 0 && (u.status === 'VALID' || u.status === 'REGISTERED') && (
            <div className="iu-issues"><span className="badge badge-success"><CheckCircle size={11} /> Clean dataset</span></div>
          )}
          <div className="iu-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => onData(u)}><Eye size={13} /> Data</button>
            <button className="btn btn-ghost btn-sm" onClick={() => onErrors(u)}><AlertTriangle size={13} /> Errors</button>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}><RefreshCw size={13} /> Replace<input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={e => pick(e.target.files[0], true)} /></label>
            <button className="btn btn-sm iu-del iu-del-ic" title="Remove file" aria-label="Remove file" onClick={() => setConfirmDel(true)}><Trash2 size={14} /></button>
          </div>
          {confirmDel && (
            <div className="modalOv" onClick={() => !busy && setConfirmDel(false)}>
              <div className="modalBox iu-delmodal" onClick={e => e.stopPropagation()} role="alertdialog" aria-label="Confirm file removal">
                <div className="iu-delmodal-h"><span className="iu-delmodal-ic"><Trash2 size={19} /></span></div>
                <div className="iu-delmodal-t">Remove this file?</div>
                <div className="iu-delmodal-d">“{u.filename}” and its <b>{records.toLocaleString()} records</b> will be archived from this lot. Kits that already consumed rows stay untouched.</div>
                <div className="iu-delmodal-a">
                  <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirmDel(false)}>Keep file</button>
                  <button className="btn btn-danger" disabled={busy} onClick={() => { setConfirmDel(false); act(() => removeUpload(u.id), 'Upload removed.'); }}>
                    {busy ? '◌ Removing…' : 'Yes, remove'}
                  </button>
                </div>
              </div>
            </div>
          )}
          {u.status === 'VALID' && <button className="btn btn-primary btn-sm w-full" style={{ marginTop: 10 }} onClick={() => act(() => registerUpload(u.id), 'Registered to inventory.')}><ShieldCheck size={14} /> Confirm registration <ArrowRight size={13} /></button>}
          {u.status === 'INVALID' && <div className="iu-blocked"><XCircle size={13} /> Registration blocked — fix errors or replace the file.</div>}
        </div>
      )}
      {busy && <div style={{ marginTop: 10 }}><div className="progress-bar"><div className="progress-fill" style={{ width: `${pct || 50}%` }} /></div><div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{pct ? `Uploading… ${pct}%` : 'Uploading / validating — large files take 1–2 min…'}</div></div>}
    </div>
  );
}

function WorkspaceInner() {
  const params = useSearchParams();
  const [lots, setLots] = useState([]);
  const [lotId, setLotId] = useState(params.get('lot_id') || '');
  const [summary, setSummary] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [errUp, setErrUp] = useState(null);
  const [dataUp, setDataUp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('ALL');
  const { addToast } = useToast();
  const refresh = useCallback(async () => {
    try { setLots(await (await import('@/services/api')).getLots()); } catch {}
    try { setSummary(await getWorkspaceSummary(lotId || undefined)); } catch (e) {}
  }, [lotId]);
  useEffect(() => { refresh(); }, [refresh]);
  const delComp = async (id, name) => {
    if (!confirm(`Delete component ${name}?`)) return;
    try { await deleteComponent(id); addToast('Component deleted.', 'success'); refresh(); }
    catch (e) { addToast(e.message, 'error'); refresh(); }
  };
  const lot = lots.find(l => l.id === lotId);

  const slots = useMemo(() => summary?.slots || [], [summary]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return slots.filter(s => {
      if (q && !s.component.name.toLowerCase().includes(q)) return false;
      const st = s.upload?.status;
      if (tab === 'ATTENTION') return st === 'INVALID' || (s.upload && (s.upload.errors > 0 || s.upload.duplicates > 0 || s.upload.cross > 0));
      if (tab === 'READY') return st === 'VALID' || st === 'REGISTERED';
      if (tab === 'EMPTY') return !s.upload;
      return true;
    });
  }, [slots, query, tab]);

  const totalRec = summary?.records ?? 0;
  const health = totalRec > 0 ? Math.round(((summary?.valid ?? 0) / totalRec) * 100) : null;
  const ready = summary?.overall_status === 'VALID';
  const attnCount = slots.filter(s => s.upload?.status === 'INVALID' || (s.upload && (s.upload.errors > 0 || s.upload.duplicates > 0 || s.upload.cross > 0))).length;

  const validateAllNow = async () => {
    setBusy(true);
    try {
      await validateAll(lotId);
      addToast('Validation queued — refreshing…', 'success');
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 3000));
        const s = await getWorkspaceSummary(lotId); setSummary(s);
        if (!s.slots?.some(x => x.upload?.status === 'VALIDATING')) { addToast('All components re-validated.', 'success'); break; }
      }
    } catch (e) { addToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="iu">
      {/* styles: ./workspace.css (iu-*) */}

      {/* ── Hero ── */}
      <div className="iu-hero">
        <div className="iu-logo"><UploadCloud size={24} /></div>
        <div>
          <div className="eyebrow">Data intake pipeline</div>
          <div className="iu-title">Component Data Upload</div>
          <div className="iu-sub">Upload & validate inventory · {lot ? `${lot.name} — ${lot.job_code}` : 'select a lot to begin'}</div>
        </div>
        <div className="spacer" />
        <select className="select" style={{ maxWidth: 290 }} value={lotId} onChange={e => setLotId(e.target.value)}>
          <option value="">Select lot…</option>
          {lots.map(l => <option key={l.id} value={l.id}>{l.name} — {l.job_code}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={15} /> Add Component</button>
      </div>

      {/* ── Readiness panel ── */}
      {summary && (
        <div className={`card iu-ready ${ready ? 'ok' : 'warn'}`}>
          <div className="iu-ready-hero">
            <div className="iu-ring">
              <svg width="84" height="84" viewBox="0 0 84 84">
                <circle cx="42" cy="42" r="35" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth="9" />
                <circle cx="42" cy="42" r="35" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={219.9} strokeDashoffset={health === null ? 219.9 : 219.9 - (219.9 * health) / 100}
                  transform="rotate(-90 42 42)" style={{ transition: 'stroke-dashoffset .6s' }} />
              </svg>
              <div className="iu-ring-c">{health === null ? '–' : `${health}%`}<small>valid</small></div>
            </div>
            <div>
              <div className="iu-ready-title">{ready ? '✓ Intake ready' : `⚠ ${attnCount} slot${attnCount === 1 ? '' : 's'} need${attnCount === 1 ? 's' : ''} action`}</div>
              <div className="iu-ready-sub">{ready ? 'All component data validated — safe for production.' : 'Resolve errors or replace files before kits consume this lot.'}</div>
            </div>
          </div>
          <div className="iu-kpis">
            <div className="iu-kpi"><b>{summary.files ?? 0} / {summary.components ?? 0}</b><span>Files uploaded</span></div>
            <div className="iu-kpi"><b>{(summary.records ?? 0).toLocaleString()}</b><span>Records</span></div>
            <div className="iu-kpi good"><b>{(summary.valid ?? 0).toLocaleString()}</b><span>Valid</span></div>
            <div className={`iu-kpi${(summary.errors ?? 0) > 0 ? ' bad' : ''}`}><b>{(summary.errors ?? 0).toLocaleString()}</b><span>Errors</span></div>
            <div className={`iu-kpi${(summary.duplicates ?? 0) > 0 ? ' warnk' : ''}`}><b>{(summary.duplicates ?? 0).toLocaleString()}</b><span>Duplicates</span></div>
            <div className={`iu-kpi${(summary.cross_conflicts ?? 0) > 0 ? ' bad' : ''}`}><b>{(summary.cross_conflicts ?? 0).toLocaleString()}</b><span>Cross-file</span></div>
          </div>
          <div className="iu-ready-f">
            <span>{lot ? `Lot context: ${lot.name}` : 'Pick a lot to validate its files'}</span>
            <button className="btn btn-primary btn-sm" disabled={busy || !lotId} onClick={validateAllNow}>
              <RefreshCw size={14} /> {busy ? 'Validating…' : 'Validate all components'}
            </button>
          </div>
        </div>
      )}

      {/* ── Toolbar ── */}
      <div className="iu-bar">
        <div className="iu-tabs">
          {[['ALL', `All (${slots.length})`], ['ATTENTION', `Attention (${attnCount})`], ['READY', 'Ready'], ['EMPTY', 'Empty']].map(([k, label]) => (
            <button key={k} className={`iu-tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        <div className="iu-search"><Search size={15} color="var(--text-muted)" /><input placeholder="Search components…" value={query} onChange={e => setQuery(e.target.value)} /></div>
      </div>

      {/* ── Slots ── */}
      <div className="iu-grid">
        {filtered.map(s => (
          <div key={s.component.id}>
            <SlotCard slot={s} lotId={lotId} onChange={refresh} onErrors={setErrUp} onData={setDataUp} />
            {!s.component.is_system && (
              <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => delComp(s.component.id, s.component.name)}>
                <Trash2 size={13} /> Delete custom component
              </button>
            )}
          </div>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon"><Search size={26} /></div>
          <div className="empty-state-title">{slots.length ? 'No slots match' : 'Loading components…'}</div>
          <div className="empty-state-desc">{slots.length ? 'Try a different search or filter tab.' : ''}</div>
        </div>
      )}

      <AddModal open={showAdd} onClose={() => setShowAdd(false)} onCreated={refresh} />
      <ErrorsModal upload={errUp} onClose={() => setErrUp(null)} />
      <DataModal upload={dataUp} onClose={() => setDataUp(null)} />
    </div>
  );
}

export default function UploadsPage() {
  return <Suspense fallback={<div className="skeleton skeleton-card" />}><WorkspaceInner /></Suspense>;
}
