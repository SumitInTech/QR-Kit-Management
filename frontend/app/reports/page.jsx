'use client';
import { useState, useEffect, useCallback, memo, useRef } from 'react';
import { BarChart3, QrCode, ShieldCheck, Factory, Download, FileText, FileSpreadsheet, ArrowRight, CheckCircle, AlertTriangle, XCircle, Package, Boxes } from 'lucide-react';
import { getQRSummary, getValidationSummary, getProductionSummary, getDailyThroughput } from '@/services/api';
import { DonutChart, ThroughputBarChart } from '@/components/ui/Charts';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';

/**
 * @typedef {Object} QRSummary
 * @property {number} [total_qr]
 * @property {number} [available_qr]
 * @property {number} [consumed_qr]
 * @property {number} [duplicate_qr]
 * @property {number} [invalid_qr]
 */
/**
 * @typedef {Object} ValidationSummary
 * @property {number} [total_uploads]
 * @property {number} [total_records]
 * @property {number} [valid_records]
 * @property {number} [duplicate_records]
 * @property {number} [empty_records]
 * @property {number} [invalid_records]
 */
/**
 * @typedef {Object} ProductionSummary
 * @property {number} [total_runs]
 * @property {number} [active_runs]
 * @property {number} [completed_runs]
 * @property {number} [total_kits]
 * @property {number} [completed_kits]
 * @property {number} [total_master_boxes]
 */

/**
 * @param {{ label: string, value?: number, color?: string }} props
 */
const StatRow = memo(function StatRow({ label, value, color }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{label}</span>
      <span style={{ fontWeight: 800, fontSize: 16, color: color || 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{(value ?? 0).toLocaleString()}</span>
    </div>
  );
});

/**
 * @param {{ icon: any, title: string, subtitle: string, accent: string, children: import('react').ReactNode, footer: import('react').ReactNode }} props
 */
const ReportCard = memo(function ReportCard({ icon: Icon, title, subtitle, accent, children, footer }) {
  return (
    <div className="card" style={{ borderTop: `3px solid ${accent}`, display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <span style={{ width: 38, height: 38, borderRadius: 11, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon size={18} color={accent} />
        </span>
        <div>
          <div className="card-title">{title}</div>
          <div className="card-subtitle">{subtitle}</div>
        </div>
      </div>
      <div style={{ flex: 1 }}>{children}</div>
      {footer && <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>{footer}</div>}
    </div>
  );
});

export default function ReportsPage() {
  const [qr, setQr] = useState(/** @type {QRSummary | null} */ (null));
  const [val, setVal] = useState(/** @type {ValidationSummary | null} */ (null));
  const [prod, setProd] = useState(/** @type {ProductionSummary | null} */ (null));
  const [throughput, setThroughput] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const { addToast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    return Promise.all([
      getQRSummary(),
      getValidationSummary(),
      getProductionSummary(),
      getDailyThroughput(14).catch(() => ({ items: [] })),
    ])
      .then(([q, v, p, t]) => {
        setQr(q);
        setVal(v);
        setProd(p);
        setThroughput(t?.items || []);
      })
      .catch(/** @param {Error} e */ (e) => addToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!showMenu) return;
    const close = (/** @type {MouseEvent} */ e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [showMenu]);

  const validPct = val?.total_records ? (val.valid_records / val.total_records * 100) : 0;
  const kitPct = prod?.total_kits ? (prod.completed_kits / prod.total_kits * 100) : 0;
  const consumedPct = qr?.total_qr ? (qr.consumed_qr / qr.total_qr * 100) : 0;

  const rows = useCallback(() => ([
    ['Section', 'Metric', 'Value'],
    ['QR', 'Total Records', String(qr?.total_qr ?? 0)],
    ['QR', 'Available', String(qr?.available_qr ?? 0)],
    ['QR', 'Consumed', String(qr?.consumed_qr ?? 0)],
    ['QR', 'Duplicate', String(qr?.duplicate_qr ?? 0)],
    ['QR', 'Invalid', String(qr?.invalid_qr ?? 0)],
    ['Validation', 'Total Uploads', String(val?.total_uploads ?? 0)],
    ['Validation', 'Total Records', String(val?.total_records ?? 0)],
    ['Validation', 'Valid Records', String(val?.valid_records ?? 0)],
    ['Validation', 'Duplicates', String(val?.duplicate_records ?? 0)],
    ['Validation', 'Empty Rows', String(val?.empty_records ?? 0)],
    ['Validation', 'Invalid', String(val?.invalid_records ?? 0)],
    ['Production', 'Total Runs', String(prod?.total_runs ?? 0)],
    ['Production', 'Active Runs', String(prod?.active_runs ?? 0)],
    ['Production', 'Completed Runs', String(prod?.completed_runs ?? 0)],
    ['Production', 'Total Kits', String(prod?.total_kits ?? 0)],
    ['Production', 'Completed Kits', String(prod?.completed_kits ?? 0)],
    ['Production', 'Master Boxes', String(prod?.total_master_boxes ?? 0)],
  ]), [qr, val, prod]);

  const downloadCSV = useCallback(() => {
    const csv = rows().map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gpay-report.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    setShowMenu(false);
  }, [rows]);

  const downloadPDF = useCallback(() => {
    const body = rows().slice(1).map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td style="text-align:right;font-weight:700">${r[2]}</td></tr>`).join('');
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>GPay Report</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{font-size:22px;margin-bottom:4px}p{font-size:12px;color:#555;margin-bottom:16px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #333;padding:7px 10px;text-align:left}th{background:#eee;font-size:11px;text-transform:uppercase}@media print{body{padding:0}}</style></head><body><h1>GPay QR Operations Report</h1><p>Exported ${new Date().toLocaleString()} · System-wide production and QR data summaries</p><table><thead><tr><th>Section</th><th>Metric</th><th>Value</th></tr></thead><tbody>${body}</tbody></table><script>window.onload=function(){window.print();};</script></body></html>`);
    w.document.close();
    setShowMenu(false);
  }, [rows]);

  if (loading) {
    return (
      <div>
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="skeleton skeleton-text" style={{ width: 220, height: 26, marginBottom: 8 }} />
          <div className="skeleton skeleton-text" style={{ width: 320 }} />
        </div>
        <div className="grid-4" style={{ marginBottom: 20 }}>
          {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton skeleton-card" />)}
        </div>
        <div className="grid-3">{[1, 2, 3].map((i) => <div key={i} className="skeleton skeleton-card" style={{ height: 280 }} />)}</div>
      </div>
    );
  }

  return (
    <div>
      <style>{`
        .kpi-strip { display: grid; grid-template-columns: repeat(4,1fr); gap: 12px; margin-bottom: 20px; }
        @media (max-width: 1024px) { .kpi-strip { grid-template-columns: repeat(2,1fr); } }
        @media (max-width: 560px) { .kpi-strip { grid-template-columns: 1fr; } }
        .kpi-mini { transition: transform .18s, box-shadow .18s; }
        .kpi-mini:hover { transform: translateY(-2px); box-shadow: var(--shadow-lift); }
      `}</style>

      {/* HERO */}
      <div className="card" style={{ marginBottom: 20, borderLeft: '4px solid var(--primary)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
            <BarChart3 size={22} />
          </span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 className="page-title" style={{ margin: 0 }}>Reports</h1>
            <p className="page-subtitle" style={{ margin: '4px 0 0' }}>System-wide production and QR data summaries</p>
          </div>
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button className="btn btn-primary btn-sm" onClick={() => setShowMenu((s) => !s)}><Download size={14} /> Download</button>
            {showMenu && (
              <div style={{ position: 'absolute', right: 0, top: 40, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: 'var(--shadow-lg)', minWidth: 190, overflow: 'hidden', zIndex: 20 }}>
                <button onClick={downloadCSV} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '11px 14px', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none', textAlign: 'left' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}>
                  <FileSpreadsheet size={16} color="var(--success)" /> Download CSV
                </button>
                <button onClick={downloadPDF} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '11px 14px', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none', textAlign: 'left' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}>
                  <FileText size={16} color="var(--danger)" /> Download PDF
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="kpi-strip">
        {[
          { label: 'Total QR', value: qr?.total_qr, icon: QrCode, c: 'var(--primary)', href: '/traceability' },
          { label: 'Valid %', value: null, pct: validPct, icon: ShieldCheck, c: 'var(--success)', href: '/validation' },
          { label: 'Kits Done', value: prod?.completed_kits, sub: `of ${(prod?.total_kits ?? 0).toLocaleString()}`, icon: Package, c: '#7c3aed', href: '/kits' },
          { label: 'Master Boxes', value: prod?.total_master_boxes, icon: Boxes, c: '#0891b2', href: '/master-boxes' },
        ].map((k) => (
          <Link key={k.label} href={k.href} style={{ textDecoration: 'none' }}>
            <div className="card kpi-mini" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <k.icon size={19} color={k.c} />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', color: 'var(--text-muted)' }}>{k.label.toUpperCase()}</div>
                <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.25, minHeight: 25, whiteSpace: 'nowrap' }}>
                  {k.pct !== undefined ? `${k.pct.toFixed(1)}%` : (k.value ?? 0).toLocaleString()}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', minHeight: 16 }}>{k.sub || '\u00A0'}</div>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* VISUAL CHARTS */}
      <div className="grid-3" style={{ marginBottom: 20, alignItems: 'stretch' }}>
        <div className="card">
          <div className="card-header">
            <div className="card-title">QR Status Breakdown</div>
            <div className="card-subtitle">Inventory distribution</div>
          </div>
          <DonutChart
            size={140}
            centerLabel="QR Pool"
            segments={[
              { label: 'Available', value: qr?.available_qr ?? 0, color: '#16a34a' },
              { label: 'Consumed', value: qr?.consumed_qr ?? 0, color: '#2563eb' },
              { label: 'Duplicate', value: qr?.duplicate_qr ?? 0, color: '#d97706' },
              { label: 'Invalid', value: qr?.invalid_qr ?? 0, color: '#dc2626' },
            ]}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">Validation Pass / Error Rate</div>
            <div className="card-subtitle">Uploaded dataset quality</div>
          </div>
          <DonutChart
            size={140}
            centerLabel="Pass Rate"
            centerValue={`${validPct.toFixed(1)}%`}
            segments={[
              { label: 'Valid', value: val?.valid_records ?? 0, color: '#16a34a' },
              { label: 'Duplicate', value: val?.duplicate_records ?? 0, color: '#d97706' },
              { label: 'Empty', value: val?.empty_records ?? 0, color: '#94a3b8' },
              { label: 'Invalid', value: val?.invalid_records ?? 0, color: '#dc2626' },
            ]}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">Daily Production Throughput</div>
            <div className="card-subtitle">Kits started & completed</div>
          </div>
          <ThroughputBarChart items={throughput} />
        </div>
      </div>

      <div className="grid-3" style={{ alignItems: 'stretch' }}>
        <ReportCard icon={QrCode} title="QR Record Summary" subtitle="Availability and quality" accent="var(--primary)"
          footer={<Link href="/traceability" className="btn btn-ghost btn-sm">Open Traceability <ArrowRight size={13} /></Link>}>
          <StatRow label="Total Records" value={qr?.total_qr} />
          <StatRow label="Available" value={qr?.available_qr} color="var(--success)" />
          <StatRow label="Consumed" value={qr?.consumed_qr} color="var(--primary)" />
          <StatRow label="Duplicate" value={qr?.duplicate_qr} color="var(--warning)" />
          <StatRow label="Invalid" value={qr?.invalid_qr} color="var(--danger)" />
          {(qr?.total_qr ?? 0) > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CheckCircle size={12} color="var(--primary)" /> {consumedPct.toFixed(1)}% consumed</span>
                <span>{(qr?.consumed_qr ?? 0).toLocaleString()} / {(qr?.total_qr ?? 0).toLocaleString()}</span>
              </div>
              <div style={{ height: 8, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 99, overflow: 'hidden', display: 'flex' }}>
                <div title="Consumed" style={{ height: '100%', background: 'var(--primary)', width: `${consumedPct.toFixed(1)}%` }} />
                <div title="Duplicate" style={{ height: '100%', background: 'var(--warning)', width: `${((qr?.duplicate_qr ?? 0) / (qr?.total_qr ?? 1) * 100).toFixed(1)}%` }} />
                <div title="Invalid" style={{ height: '100%', background: 'var(--danger)', width: `${((qr?.invalid_qr ?? 0) / (qr?.total_qr ?? 1) * 100).toFixed(1)}%` }} />
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <span><span style={{ color: 'var(--primary)' }}>■</span> Consumed</span>
                <span><span style={{ color: 'var(--warning)' }}>■</span> Duplicate</span>
                <span><span style={{ color: 'var(--danger)' }}>■</span> Invalid</span>
              </div>
            </div>
          )}
        </ReportCard>

        <ReportCard icon={ShieldCheck} title="Validation Summary" subtitle="Upload quality" accent="var(--success)"
          footer={<Link href="/validation" className="btn btn-ghost btn-sm">Inspect Validation <ArrowRight size={13} /></Link>}>
          <StatRow label="Total Uploads" value={val?.total_uploads} />
          <StatRow label="Total Records" value={val?.total_records} />
          <StatRow label="Valid Records" value={val?.valid_records} color="var(--success)" />
          <StatRow label="Duplicates" value={val?.duplicate_records} color="var(--warning)" />
          <StatRow label="Empty Rows" value={val?.empty_records} color="var(--text-muted)" />
          <StatRow label="Invalid" value={val?.invalid_records} color="var(--danger)" />
          {(val?.total_records ?? 0) > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <span style={{ color: 'var(--success)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}><CheckCircle size={12} /> {validPct.toFixed(1)}% valid</span>
                <span style={{ color: 'var(--text-muted)' }}>{(val?.valid_records ?? 0).toLocaleString()} valid</span>
              </div>
              <div className="progress-bar"><div className="progress-fill success" style={{ width: `${validPct.toFixed(1)}%` }} /></div>
              {(val?.duplicate_records ?? 0) > 0 && (
                <div style={{ marginTop: 10, background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', borderRadius: 8, padding: '8px 10px', fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                  <AlertTriangle size={14} color="var(--warning)" /> {(val?.duplicate_records ?? 0).toLocaleString()} duplicates need review
                </div>
              )}
              {(val?.invalid_records ?? 0) > 0 && (
                <div style={{ marginTop: 8, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 8, padding: '8px 10px', fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                  <XCircle size={14} color="var(--danger)" /> {(val?.invalid_records ?? 0).toLocaleString()} invalid rows blocked
                </div>
              )}
            </div>
          )}
        </ReportCard>

        <ReportCard icon={Factory} title="Production Summary" subtitle="Runs, kits and boxes" accent="#7c3aed"
          footer={<div style={{ display: 'flex', gap: 8 }}><Link href="/production-runs" className="btn btn-ghost btn-sm">Runs <ArrowRight size={13} /></Link><Link href="/kits" className="btn btn-ghost btn-sm">Kits <ArrowRight size={13} /></Link></div>}>
          <StatRow label="Total Runs" value={prod?.total_runs} />
          <StatRow label="Active Runs" value={prod?.active_runs} color="var(--warning)" />
          <StatRow label="Completed Runs" value={prod?.completed_runs} color="var(--success)" />
          <StatRow label="Total Kits" value={prod?.total_kits} />
          <StatRow label="Completed Kits" value={prod?.completed_kits} color="var(--success)" />
          <StatRow label="Master Boxes" value={prod?.total_master_boxes} color="var(--primary)" />
          {(prod?.total_kits ?? 0) > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <span style={{ color: 'var(--success)', fontWeight: 700 }}>{kitPct.toFixed(1)}% kits completed</span>
                <span style={{ color: 'var(--text-muted)' }}>{(prod?.completed_kits ?? 0).toLocaleString()} / {(prod?.total_kits ?? 0).toLocaleString()}</span>
              </div>
              <div className="progress-bar"><div className="progress-fill success" style={{ width: `${kitPct.toFixed(1)}%` }} /></div>
            </div>
          )}
        </ReportCard>
      </div>
    </div>
  );
}
