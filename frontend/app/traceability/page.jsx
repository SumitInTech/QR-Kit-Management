'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useCallback, useMemo, memo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search, GitBranch, QrCode, Package, Boxes, Factory, Copy, Check,
  Printer, Sparkles, Zap, Clock, ChevronRight, ScanLine, History, X,
} from 'lucide-react';
import { searchTraceability } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import { printKitLabel } from '@/utils/printLabel';

/**
 * @typedef {Object} TraceComponent
 * @property {string} [component_type_name]
 * @property {string} [qr_code]
 * @property {string} [scanned_at]
 */
/**
 * @typedef {Object} TraceKit
 * @property {string} kit_number
 * @property {string} [kit_qr_code]
 * @property {string} [component_summary]
 * @property {number} total_consumed
 * @property {number} total_required
 * @property {string} [kit_status]
 */
/**
 * @typedef {Object} TraceEvent
 * @property {string} event_type
 * @property {string} [description]
 * @property {string} timestamp
 */
/**
 * @typedef {Object} TraceResult
 * @property {boolean} [found]
 * @property {string} [query_type]
 * @property {string} [qr_code]
 * @property {string} [component_name]
 * @property {string} [qr_status]
 * @property {string} [kit_number]
 * @property {string} [kit_status]
 * @property {string} [kit_qr_code]
 * @property {string} [kit_qr_image]
 * @property {string} [master_box_number]
 * @property {string} [master_qr_code]
 * @property {string} [master_qr_image]
 * @property {string} [run_number]
 * @property {string} [client_name]
 * @property {string} [job_code]
 * @property {string} [lot_name]
 * @property {string} [component_summary]
 * @property {TraceComponent[]} [components]
 * @property {TraceKit[]} [kits]
 * @property {Record<string,number>} [component_totals]
 * @property {TraceEvent[]} [timeline]
 */

const TYPE_META = {
  QR: { label: 'QR Record', icon: QrCode, c: '#2563eb', bg: 'rgba(37,99,235,.12)', solid: '#2563eb' },
  KIT: { label: 'Kit', icon: Package, c: '#7c3aed', bg: 'rgba(124,58,237,.12)', solid: '#7c3aed' },
  BOX: { label: 'Master Box', icon: Boxes, c: '#0891b2', bg: 'rgba(8,145,178,.12)', solid: '#0891b2' },
  RUN: { label: 'Production Run', icon: Factory, c: '#d97706', bg: 'rgba(245,158,11,.14)', solid: '#d97706' },
};

const QUICK = [
  { code: 'DEMO-QR-00001', tag: 'QR', icon: QrCode, c: '#2563eb' },
  { code: 'KIT-000001', tag: 'KIT', icon: Package, c: '#7c3aed' },
  { code: 'KITQR-KIT-000001', tag: 'KIT QR', icon: ScanLine, c: '#16a34a' },
  { code: 'BOX-000001', tag: 'BOX', icon: Boxes, c: '#0891b2' },
  { code: 'MQR-BOX-000001', tag: 'MQR', icon: Zap, c: '#d97706' },
];

const RECENT_KEY = 'gpay-trace-recents';

/** @returns {string[]} */
function loadRecents() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
}

/**
 * @param {string} v
 */
function CopyBtn({ v }) {
  const [ok, setOk] = useState(false);
  if (!v) return null;
  return (
    <button
      title="Copy"
      onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(v); setOk(true); setTimeout(() => setOk(false), 1200); }}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 8, background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: ok ? 'var(--success)' : 'var(--text-muted)', cursor: 'pointer', flexShrink: 0 }}
    >
      {ok ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

const ChainStep = memo(function ChainStep({ icon: Icon, label, value, color, bg, active, done, onClick, last }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0 }}>
      <button
        onClick={onClick}
        style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${active ? color : 'var(--border)'}`, background: active ? bg : 'var(--surface)', cursor: value ? 'pointer' : 'default', opacity: value ? 1 : 0.45, transition: 'all .2s', textAlign: 'left', minWidth: 0, boxShadow: active ? `0 0 0 3px ${color}22, 0 4px 14px ${color}33` : 'none' }}
      >
        <span style={{ width: 32, height: 32, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: done || active ? color : 'var(--bg-secondary)', color: done || active ? '#fff' : 'var(--text-muted)', flexShrink: 0, transition: 'all .2s' }}>
          {done && !active ? <Check size={15} /> : <Icon size={15} />}
        </span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 10, fontWeight: 800, letterSpacing: '.1em', color: active ? color : 'var(--text-muted)' }}>{label}</span>
          <span className="font-mono" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value || '—'}</span>
        </span>
      </button>
      {!last && <ChevronRight size={16} color="var(--text-muted)" style={{ margin: '0 4px', flexShrink: 0 }} />}
    </div>
  );
});

function TraceabilityInner() {
  const params = useSearchParams();
  const qParam = params.get('q') || '';
  const [query, setQuery] = useState(qParam);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(/** @type {TraceResult | null} */ (null));
  const [recents, setRecents] = useState(/** @type {string[]} */ ([]));
  const [focusStep, setFocusStep] = useState(3);
  const [eventFilter, setEventFilter] = useState('ALL');
  const { addToast } = useToast();

  useEffect(() => { setRecents(loadRecents()); }, []);
  useEffect(() => { setQuery(qParam); }, [qParam]);

  const runSearch = useCallback(async (/** @type {string} */ q) => {
    const v = (q || '').trim();
    if (!v) return;
    setLoading(true);
    setResult(null);
    setEventFilter('ALL');
    setFocusStep(3);
    try {
      const r = await searchTraceability(v);
      setResult(r);
      const nx = [v, ...loadRecents().filter((x) => x !== v)].slice(0, 6);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(nx)); } catch {}
      setRecents(nx);
    } catch (err) { addToast(err.message, 'error'); }
    finally { setLoading(false); }
  }, [addToast]);

  useEffect(() => { if (qParam) runSearch(qParam); }, [qParam, runSearch]);

  const handleSearch = useCallback((e) => { e.preventDefault(); runSearch(query); }, [query, runSearch]);

  const meta = useMemo(() => TYPE_META[result?.query_type] || TYPE_META.QR, [result]);
  const MetaIcon = meta.icon;

  const chain = useMemo(() => ([
    { key: 'qr', label: 'QR CODE', value: result?.qr_code, icon: QrCode, c: '#2563eb', bg: 'rgba(37,99,235,.1)' },
    { key: 'kit', label: 'KIT', value: result?.kit_number, icon: Package, c: '#7c3aed', bg: 'rgba(124,58,237,.1)' },
    { key: 'box', label: 'MASTER BOX', value: result?.master_box_number, icon: Boxes, c: '#0891b2', bg: 'rgba(8,145,178,.1)' },
    { key: 'run', label: 'RUN', value: result?.run_number, icon: Factory, c: '#d97706', bg: 'rgba(245,158,11,.12)' },
  ]), [result]);

  const focusDetail = useMemo(() => {
    if (!result) return null;
    const s = chain[focusStep];
    const map = {
      qr: { title: result.qr_code, rows: [['Component', result.component_name], ['QR Status', result.qr_status], ['Client', result.client_name], ['Job', result.job_code], ['Lot', result.lot_name]] },
      kit: { title: result.kit_number, rows: [['Kit Status', result.kit_status], ['Kit QR', result.kit_qr_code], ['Contents', result.component_summary || `${(result.components || []).length} items`], ['Run', result.run_number]] },
      box: { title: result.master_box_number, rows: [['Master QR', result.master_qr_code], ['Kits', String((result.kits || []).length || '—')], ['Run', result.run_number], ['Client', result.client_name]] },
      run: { title: result.run_number, rows: [['Client', result.client_name], ['Job', result.job_code], ['Lot', result.lot_name], ['Box', result.master_box_number]] },
    };
    return { step: s, ...(map[s.key] || map.qr) };
  }, [result, focusStep, chain]);

  const eventTypes = useMemo(() => {
    const t = result?.timeline || [];
    return ['ALL', ...Array.from(new Set(t.map((e) => e.event_type)))];
  }, [result]);

  const filteredEvents = useMemo(() => {
    const t = result?.timeline || [];
    return eventFilter === 'ALL' ? t : t.filter((e) => e.event_type === eventFilter);
  }, [result, eventFilter]);

  const qrImage = result?.query_type === 'BOX' ? result?.master_qr_image : (result?.kit_qr_image || result?.master_qr_image);
  const qrCodeText = result?.query_type === 'BOX' ? result?.master_qr_code : (result?.kit_qr_code || result?.qr_code);

  return (
    <div>
      <style>{`
        .trace-hero { position: relative; overflow: hidden; border-radius: 20px; padding: 30px 28px; background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow-card); }
        @keyframes drift { from { transform: translate(0,0) scale(1); } to { transform: translate(30px,-20px) scale(1.15); } }
        @keyframes scanline { 0% { top: 6%; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { top: 90%; opacity: 0; } }
        @keyframes popIn { from { opacity: 0; transform: translateY(14px) scale(.98); } to { opacity: 1; transform: none; } }
        .pop { animation: popIn .45s cubic-bezier(.22,1,.36,1) both; }
        .chip { transition: all .18s; cursor: pointer; }
        .chip:hover { transform: translateY(-2px); border-color: var(--border-focus) !important; box-shadow: var(--shadow); }
        .trace-grid { display: grid; grid-template-columns: 1fr 360px; gap: 20px; align-items: start; }
        @media (max-width: 1024px) { .trace-grid { grid-template-columns: 1fr; } .trace-hero { padding: 22px 18px; } }
        .chain-row { display: flex; align-items: center; gap: 2px; }
        @media (max-width: 768px) { .chain-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .chain-row svg.lucide-chevron-right { display: none; } }
      `}</style>

      {/* HERO */}
      <div className="trace-hero pop">
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: 'var(--primary)' }}>
              <Sparkles size={13} /> TRACEABILITY
            </span>
            <span className="live-dot" />
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>live chain lookup</span>
          </div>
          <h1 style={{ fontSize: 'clamp(24px,3.4vw,34px)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-.02em', lineHeight: 1.1 }}>
            Follow any code end-to-end.
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, marginTop: 6 }}>QR → Kit → Master Box → Run. Paste a code, hit search, click chain nodes to inspect.</p>

          <form onSubmit={handleSearch} style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search size={17} color="#64748b" style={{ position: 'absolute', left: 14, top: 15 }} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="QR, KIT-000001, KITQR-…, BOX-000001, MQR-…, PR-…"
                autoFocus
                spellCheck={false}
                style={{ width: '100%', height: 48, borderRadius: 14, border: '1.5px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text)', padding: '0 44px 0 42px', fontSize: 15, fontFamily: 'monospace', outline: 'none' }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--primary)'; e.currentTarget.style.boxShadow = '0 0 0 3px var(--input-focus-ring)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.boxShadow = 'none'; }}
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} style={{ position: 'absolute', right: 10, top: 12, width: 24, height: 24, borderRadius: 8, background: 'var(--bg-secondary)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)' }}>
                  <X size={13} />
                </button>
              )}
              {loading && <div style={{ position: 'absolute', left: 12, right: 12, height: 2, overflow: 'hidden', borderRadius: 99, background: 'var(--bg-secondary)', bottom: 8 }}><div style={{ position: 'absolute', top: 0, height: '100%', width: '40%', borderRadius: 99, background: 'var(--primary)', animation: 'scanline 1.1s ease-in-out infinite', left: 0 }} /></div>}
            </div>
            <button type="submit" disabled={loading || !query.trim()} className="btn btn-primary btn-lg" style={{ borderRadius: 14, padding: '0 26px', fontSize: 15 }}>
              {loading ? '◌ Tracing…' : <><Zap size={16} /> Trace</>}
            </button>
          </form>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {QUICK.map((q) => (
              <button key={q.code} className="chip" onClick={() => { setQuery(q.code); runSearch(q.code); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 11px', borderRadius: 20, background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 12, fontFamily: 'monospace', fontWeight: 600 }}>
                <q.icon size={13} color={q.c} /> {q.code}
              </button>
            ))}
          </div>

          {recents.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}><History size={12} /> RECENT</span>
              {recents.map((r) => (
                <button key={r} onClick={() => { setQuery(r); runSearch(r); }} style={{ fontSize: 11.5, fontFamily: 'monospace', color: 'var(--primary)', background: 'var(--primary-light)', border: '1px solid var(--border)', padding: '4px 10px', borderRadius: 20, cursor: 'pointer' }}>{r}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* LOADING */}
      {loading && (
        <div style={{ marginTop: 20 }} className="pop">
          <div className="card" style={{ position: 'relative', overflow: 'hidden', textAlign: 'center', padding: 36 }}>
            <ScanLine size={34} color="var(--primary)" className="spinner" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontWeight: 800, fontSize: 16 }}>Tracing chain…</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>Resolving QR → Kit → Box → Run</div>
            <div style={{ position: 'absolute', left: 0, right: 0, height: 2, background: 'var(--primary)', animation: 'scanline 1.4s ease-in-out infinite' }} />
          </div>
        </div>
      )}

      {/* EMPTY */}
      {!loading && !result && (
        <div className="card pop" style={{ marginTop: 20, textAlign: 'center', padding: '48px 24px', borderStyle: 'dashed' }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <GitBranch size={32} color="var(--primary)" />
          </div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Start with any code</div>
          <div style={{ color: 'var(--text-secondary)', fontSize: 13.5, marginTop: 6 }}>Click a quick chip above or paste from a printed label — deep links like <code>?q=KIT-000001</code> work too.</div>
        </div>
      )}

      {/* NOT FOUND */}
      {!loading && result && result.found === false && (
        <div className="card pop" style={{ marginTop: 20, textAlign: 'center', padding: '44px 24px' }}>
          <GitBranch size={40} color="var(--text-muted)" style={{ margin: '0 auto 14px' }} />
          <div style={{ fontSize: 18, fontWeight: 800 }}>No chain found</div>
          <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>No record matching <strong className="font-mono">“{query}”</strong>. Check the code or try a quick chip.</div>
        </div>
      )}

      {/* RESULT */}
      {!loading && result && result.found !== false && (
        <div style={{ marginTop: 20 }} className="pop">
          <div className="card" style={{ marginBottom: 16, borderLeft: `4px solid ${meta.c}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ width: 46, height: 46, borderRadius: 14, background: meta.solid, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                <MetaIcon size={22} />
              </span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="badge badge-primary">{meta.label}</span>
                  {result.qr_status && <span className="badge badge-success">{result.qr_status}</span>}
                  {result.kit_status && <span className={`badge badge-${result.kit_status === 'COMPLETED' ? 'success' : 'warning'}`}>{result.kit_status}</span>}
                </div>
                <div className="font-mono" style={{ fontSize: 19, fontWeight: 800, marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {qrCodeText || query} <CopyBtn v={qrCodeText || query} />
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {[result.client_name, result.job_code, result.lot_name].filter(Boolean).join(' › ') || 'Full genealogy below — click chain nodes'}
                </div>
              </div>
              {qrImage && (
                <div style={{ textAlign: 'center', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 10 }}>
                  <img src={`data:image/png;base64,${qrImage}`} alt="code" style={{ width: 96, height: 96, borderRadius: 8, margin: '0 auto' }} />
                  <button className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={() => printKitLabel(result)}><Printer size={13} /> Print</button>
                </div>
              )}
            </div>

            <div className="chain-row" style={{ marginTop: 16 }}>
              {chain.map((s, i) => (
                <ChainStep key={s.key} icon={s.icon} label={s.label} value={s.value} color={s.c} bg={s.bg}
                  active={focusStep === i} done={!!s.value} last={i === chain.length - 1}
                  onClick={() => s.value && setFocusStep(i)} />
              ))}
            </div>

            {focusDetail && (
              <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(focusDetail.rows || []).filter(([, v]) => v).map(([k, v]) => (
                  <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, background: 'var(--tile-bg)', border: '1px solid var(--border)', borderRadius: 20, padding: '6px 6px 6px 12px' }}>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: 11 }}>{String(k).toUpperCase()}</span>
                    <span className="font-mono" style={{ fontWeight: 700 }}>{String(v).slice(0, 32)}</span>
                    <CopyBtn v={String(v)} />
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="trace-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
              {result.query_type === 'KIT' && (
                <div className="card">
                  <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Kit Contents ({(result.components || []).length}) {result.component_summary ? <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>— {result.component_summary}</span> : null}</div>
                  <div className="table-container">
                    <table className="table">
                      <thead><tr><th>Component</th><th>QR Code</th><th>Scanned At</th></tr></thead>
                      <tbody>
                        {(result.components || []).map((c, i) => (
                          <tr key={i}>
                            <td style={{ fontWeight: 600 }}>{c.component_type_name}</td>
                            <td className="font-mono">{c.qr_code || '—'}</td>
                            <td style={{ fontSize: 12 }}>{c.scanned_at ? new Date(c.scanned_at).toLocaleString() : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {result.query_type === 'BOX' && (
                <div className="card">
                  {result.component_totals && Object.keys(result.component_totals).length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>Total Components</div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {Object.entries(result.component_totals).map(([n, q]) => (
                          <span key={n} className="badge badge-primary">{n} × {q}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Kits in Box ({(result.kits || []).length})</div>
                  <div className="table-container">
                    <table className="table">
                      <thead><tr><th>Kit</th><th>Kit QR</th><th>Items</th><th>Status</th></tr></thead>
                      <tbody>
                        {(result.kits || []).map((k) => (
                          <tr key={k.kit_number}>
                            <td className="font-mono" style={{ fontWeight: 700 }}>{k.kit_number}</td>
                            <td className="font-mono text-sm">{k.kit_qr_code || '—'}</td>
                            <td style={{ fontWeight: 700 }}>{k.total_consumed}/{k.total_required}</td>
                            <td><span className={`badge badge-${k.kit_status === 'COMPLETED' ? 'success' : 'warning'}`}>{k.kit_status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {result.query_type !== 'KIT' && result.query_type !== 'BOX' && (
                <div className="card">
                  <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}><Clock size={15} color="var(--primary)" /> Genealogy</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
                    {[['QR', result.qr_code, '#2563eb'], ['Kit', result.kit_number, '#7c3aed'], ['Box', result.master_box_number, '#0891b2'], ['Run', result.run_number, '#d97706']].map(([l, v, c]) => (
                      <div key={l} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, background: 'var(--bg)' }}>
                        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.1em', color: c }}>{l}</div>
                        <div className="font-mono" style={{ fontWeight: 700, fontSize: 13, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6 }}>{v || '—'} {v ? <CopyBtn v={v} /> : null}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="card" style={{ position: 'sticky', top: 76 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>Event Timeline</div>
                <span className="badge badge-neutral">{filteredEvents.length} events</span>
              </div>
              {eventTypes.length > 2 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                  {eventTypes.map((t) => (
                    <button key={t} onClick={() => setEventFilter(t)} className={`btn btn-sm ${eventFilter === t ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 28, fontSize: 11 }}>{t === 'ALL' ? 'All' : t.replace(/_/g, ' ').slice(0, 18)}</button>
                  ))}
                </div>
              )}
              {filteredEvents.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No events yet.</div>
              ) : (
                <div className="timeline" style={{ maxHeight: 520, overflowY: 'auto', paddingRight: 4 }}>
                  {filteredEvents.map((ev, i) => (
                    <div key={i} className="timeline-item">
                      <div className="timeline-left">
                        <div className="timeline-dot" style={{ background: ev.event_type.includes('COMPLETE') || ev.event_type.includes('CREATED') ? 'var(--success)' : ev.event_type.includes('SCAN') ? 'var(--primary)' : 'var(--warning)', boxShadow: '0 0 0 3px var(--bg-secondary)' }} />
                        {i < filteredEvents.length - 1 && <div className="timeline-line" />}
                      </div>
                      <div className="timeline-content">
                        <div className="timeline-event">{ev.event_type.replace(/_/g, ' ')}</div>
                        {ev.description && <div className="timeline-desc">{ev.description}</div>}
                        <div className="timeline-time">{new Date(ev.timestamp).toLocaleString()}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TraceabilityPage() {
  return (
    <Suspense fallback={<div className="skeleton skeleton-card" />}>
      <TraceabilityInner />
    </Suspense>
  );
}
