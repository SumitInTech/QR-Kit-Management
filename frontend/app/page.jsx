'use client';
import { useState, useEffect, useCallback, memo } from 'react';
import {
  QrCode, Package, Boxes, CheckCircle, Activity, Upload, Users, TrendingUp, History
} from 'lucide-react';
import { getDashboardStats, getValidationSummary, getAuditLogs, getQRSummary, getDailyThroughput } from '@/services/api';
import { DonutChart, ThroughputBarChart } from '@/components/ui/Charts';
import Link from 'next/link';

/**
 * @typedef {Object} DashboardStats
 * @property {number} [total_qr]
 * @property {number} [valid_qr]
 * @property {number} [used_qr]
 * @property {number} [completed_kits]
 * @property {number} [master_boxes]
 * @property {number} [active_production_runs]
 * @property {number} [total_uploads]
 * @property {number} [total_clients]
 */

/**
 * @typedef {Object} ValidationSummary
 * @property {number} [valid_records]
 * @property {number} [total_records]
 */

/**
 * @typedef {Object} AuditLogItem
 * @property {string|number} id
 * @property {string} event_type
 * @property {string} [description]
 * @property {string} [actor]
 * @property {string} [created_at]
 * @property {string} [entity_reference]
 */

/**
 * @typedef {Object} StatConfig
 * @property {string} key
 * @property {string} label
 * @property {import('lucide-react').LucideIcon} icon
 * @property {string} color
 * @property {string} bg
 * @property {string} bar
 */

/** @type {StatConfig[]} */
const statConfig = [
  { key: 'total_qr', label: 'Total QR Records', icon: QrCode, color: '#2563eb', bg: 'rgba(37,99,235,0.1)', bar: 'linear-gradient(90deg,#3b82f6,#1d4ed8)' },
  { key: 'valid_qr', label: 'Available QR', icon: CheckCircle, color: '#16a34a', bg: 'rgba(22,163,74,0.1)', bar: 'linear-gradient(90deg,#22c55e,#15803d)' },
  { key: 'used_qr', label: 'Consumed QR', icon: TrendingUp, color: '#d97706', bg: 'rgba(245,158,11,0.12)', bar: 'linear-gradient(90deg,#fbbf24,#d97706)' },
  { key: 'completed_kits', label: 'Completed Kits', icon: Package, color: '#7c3aed', bg: 'rgba(124,58,237,0.1)', bar: 'linear-gradient(90deg,#a78bfa,#7c3aed)' },
  { key: 'master_boxes', label: 'Master Boxes', icon: Boxes, color: '#0891b2', bg: 'rgba(8,145,178,0.1)', bar: 'linear-gradient(90deg,#22d3ee,#0891b2)' },
  { key: 'active_production_runs', label: 'Active Runs', icon: Activity, color: '#dc2626', bg: 'rgba(220,38,38,0.08)', bar: 'linear-gradient(90deg,#f87171,#dc2626)' },
  { key: 'total_uploads', label: 'Total Uploads', icon: Upload, color: '#9333ea', bg: 'rgba(147,51,234,0.1)', bar: 'linear-gradient(90deg,#c084fc,#9333ea)' },
  { key: 'total_clients', label: 'Clients', icon: Users, color: '#0f766e', bg: 'rgba(15,118,110,0.1)', bar: 'linear-gradient(90deg,#2dd4bf,#0f766e)' },
];

/**
 * @typedef {Object} KPICardProps
 * @property {string} label
 * @property {number} [value]
 * @property {import('lucide-react').LucideIcon} icon
 * @property {string} color
 * @property {string} bg
 * @property {string} bar
 * @property {boolean} loading
 * @property {number} index
 */

/**
 * @param {KPICardProps} props
 */
const KPICard = memo(function KPICard({ label, value, icon: Icon, color, bg, bar, loading, index }) {
  return (
    <div className="kpi-card" style={{ '--accent': bar, '--accent-soft': bg, '--stagger': `${index * 55}ms` }}>
      <div className="kpi-icon" style={{ background: bg }}>
        <Icon size={20} color={color} />
      </div>
      {loading
        ? <div className="skeleton skeleton-text" style={{ width: 60, height: 32 }} />
        : <div className="kpi-value">{(value ?? 0).toLocaleString()}</div>
      }
      <div className="kpi-label" style={{ marginTop: 8 }}>{label}</div>
    </div>
  );
});

/**
 * @typedef {Object} QuickLink
 * @property {string} label
 * @property {string} desc
 * @property {string} href
 * @property {string} color
 * @property {string} soft
 * @property {import('lucide-react').LucideIcon} icon
 */

/** @type {QuickLink[]} */
const quickLinks = [
  { label: 'Upload Data', desc: 'Upload Excel or CSV files', href: '/uploads', color: '#2563eb', soft: 'rgba(37,99,235,0.08)', icon: Upload },
  { label: 'Start Production', desc: 'Create a production run', href: '/production-runs', color: '#16a34a', soft: 'rgba(22,163,74,0.08)', icon: Package },
  { label: 'QR Scanner', desc: 'Open operator scan mode', href: '/scanner', color: '#7c3aed', soft: 'rgba(124,58,237,0.08)', icon: QrCode },
  { label: 'Traceability', desc: 'Search QR / Kit / Box', href: '/traceability', color: '#d97706', soft: 'rgba(245,158,11,0.1)', icon: Activity },
];

/**
 * @typedef {Object} FunnelStage
 * @property {string} label
 * @property {number} [value]
 * @property {import('lucide-react').LucideIcon} icon
 * @property {string} color
 */

/**
 * @param {{ stage: FunnelStage, index: number, isLast: boolean, loading: boolean }} props
 */
const FunnelStageCard = memo(function FunnelStageCard({ stage, index, isLast, loading }) {
  const FIcon = stage.icon;
  return (
    <div key={stage.label} className="funnel-stage" style={{ '--stagger': `${index * 70}ms` }}>
      <div className="funnel-node">
        <span className="funnel-icon" style={{ color: stage.color, background: `${stage.color}14` }}>
          <FIcon size={18} />
        </span>
        <span className="funnel-value">{loading ? '—' : (stage.value ?? 0).toLocaleString()}</span>
        <span className="funnel-label">{stage.label}</span>
      </div>
      {!isLast && <span className="flow-link"><span className="flow-dot" /></span>}
    </div>
  );
});

/**
 * @param {{ item: AuditLogItem }} props
 */
const ActivityItem = memo(function ActivityItem({ item }) {
  return (
    <div key={item.id} className="activity-item">
      <span className="activity-dot" style={{ background: eventColor(item.event_type) }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="activity-text">{item.description || item.event_type.replace(/_/g, ' ')}</div>
        <div className="activity-sub">{item.actor} · {timeAgo(item.created_at)}</div>
      </div>
      <span className="font-mono text-sm" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
        {(item.entity_reference || '').slice(0, 18)}
      </span>
    </div>
  );
});

/**
 * @param {{ link: QuickLink, index: number }} props
 */
const QuickLinkCard = memo(function QuickLinkCard({ link, index }) {
  const LIcon = link.icon;
  return (
    <Link key={link.href} href={link.href} style={{ textDecoration: 'none' }}>
      <div className="card qlink" style={{ '--accent': link.color, '--accent-soft': link.soft, '--stagger': `${index * 60}ms` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="kpi-icon" style={{ background: link.soft, marginBottom: 0 }}>
            <LIcon size={20} color={link.color} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', letterSpacing: '-0.01em' }}>{link.label}</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{link.desc}</div>
          </div>
          <span className="qlink-arrow" style={{ color: link.color, fontSize: 20, fontWeight: 700 }}>→</span>
        </div>
      </div>
    </Link>
  );
});

/**
 * @param {string} [iso]
 * @returns {string}
 */
function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/**
 * @param {string} [t]
 * @returns {string}
 */
function eventColor(t = '') {
  if (t.includes('REJECT') || t.includes('FAIL')) return '#dc2626';
  if (t.includes('SCAN') || t.includes('COMPLET') || t.includes('CREATED') || t.includes('BOX') || t.includes('KIT')) return '#16a34a';
  if (t.includes('UPLOAD') || t.includes('VALIDATION') || t.includes('PRODUCTION') || t.includes('START')) return '#2563eb';
  return '#94a3b8';
}

export default function DashboardPage() {
  /** @type {[DashboardStats | null, Function]} */
  const [stats, setStats] = useState(null);
  /** @type {[ValidationSummary | null, Function]} */
  const [validation, setValidation] = useState(null);
  const [qrSummary, setQrSummary] = useState(null);
  const [throughput, setThroughput] = useState([]);
  /** @type {[AuditLogItem[], Function]} */
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    return Promise.all([
      getDashboardStats(),
      getValidationSummary().catch(() => null),
      getAuditLogs({ page: 1, page_size: 7 }).catch(() => ({ items: [] })),
      getQRSummary().catch(() => null),
      getDailyThroughput(14).catch(() => ({ items: [] })),
    ])
      .then(([s, v, a, q, t]) => {
        setStats(s);
        setValidation(v);
        setActivity(a.items || []);
        setQrSummary(q);
        setThroughput(t?.items || []);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  /** @type {FunnelStage[]} */
  const funnel = [
    { label: 'Valid QR', value: validation?.valid_records ?? stats?.valid_qr, icon: CheckCircle, color: '#2563eb' },
    { label: 'Consumed', value: stats?.used_qr, icon: TrendingUp, color: '#d97706' },
    { label: 'Kits Complete', value: stats?.completed_kits, icon: Package, color: '#7c3aed' },
    { label: 'Master Boxes', value: stats?.master_boxes, icon: Boxes, color: '#0891b2' },
  ];

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div className="eyebrow">Operations Console</div>
            <h1 className="page-title">GPay QR Operations</h1>
            <p className="page-subtitle">Production overview and operational status</p>
          </div>
          <span className="system-live"><span className="live-dot" /> {loading ? 'Connecting…' : error ? 'Backend Offline' : 'Live from Database'}</span>
        </div>
      </div>

      {error && (
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 'var(--radius)', padding: 16, marginBottom: 24, color: 'var(--danger)', fontSize: 14 }}>
          ⚠ Could not load dashboard stats: {error}. Make sure the backend is running.
        </div>
      )}

      <div className="grid-kpi" style={{ marginBottom: 32 }}>
        {statConfig.map((s, i) => (
          <KPICard key={s.key} index={i} loading={loading} value={stats?.[s.key]} {...s} />
        ))}
      </div>

      {/* Live Pipeline Funnel */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div className="card-title">Live Pipeline</div>
            <div className="card-subtitle">QR → consumed → kits → master boxes, right now</div>
          </div>
          <span className="system-live"><span className="live-dot" /> Live</span>
        </div>
        <div className="funnel">
          {funnel.map((f, i) => (
            <FunnelStageCard key={f.label} stage={f} index={i} isLast={i >= funnel.length - 1} loading={loading} />
          ))}
        </div>
      </div>

      {/* Visual Analytics */}
      <div className="grid-2" style={{ marginBottom: 24, alignItems: 'stretch' }}>
        <div className="card">
          <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div className="card-title">QR Status Breakdown</div>
              <div className="card-subtitle">Available vs consumed, duplicate & invalid</div>
            </div>
            <Link href="/reports" className="btn btn-ghost btn-sm">Reports →</Link>
          </div>
          <DonutChart
            loading={loading}
            centerLabel="Total QR"
            segments={[
              { label: 'Available', value: qrSummary?.available_qr ?? stats?.valid_qr ?? 0, color: '#16a34a' },
              { label: 'Consumed', value: qrSummary?.consumed_qr ?? stats?.used_qr ?? 0, color: '#2563eb' },
              { label: 'Duplicate', value: qrSummary?.duplicate_qr ?? 0, color: '#d97706' },
              { label: 'Invalid', value: qrSummary?.invalid_qr ?? 0, color: '#dc2626' },
            ]}
          />
        </div>

        <div className="card">
          <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div className="card-title">Daily Production Throughput</div>
              <div className="card-subtitle">Kits started vs completed across active days</div>
            </div>
            <Link href="/production-runs" className="btn btn-ghost btn-sm">Runs →</Link>
          </div>
          <ThroughputBarChart items={throughput} loading={loading} />
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 24, alignItems: 'start' }}>
        {/* Recent Activity */}
        <div className="card">
          <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div className="card-title">Recent Activity</div>
              <div className="card-subtitle">Latest system events from the audit log</div>
            </div>
            <Link href="/audit-logs" className="btn btn-ghost btn-sm"><History size={13} /> All</Link>
          </div>
          {loading ? (
            <div>{[1,2,3,4].map(i => <div key={i} className="skeleton skeleton-text" style={{ marginBottom: 10 }} />)}</div>
          ) : activity.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>No events yet — upload a file or scan a QR to start the trail.</div>
          ) : (
            <div className="activity-feed">
              {activity.map(a => (
                <ActivityItem key={a.id} item={a} />
              ))}
            </div>
          )}
        </div>

        {/* Quick Links */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {quickLinks.map((l, i) => (
            <QuickLinkCard key={l.href} link={l} index={i} />
          ))}
        </div>
      </div>

      {/* Demo Note */}
      <div style={{ background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', borderRadius: 'var(--radius)', padding: '12px 16px', fontSize: 13, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span>⚡</span>
        <span><strong>Demo Mode</strong> — Seeded data: Client <strong>GPay</strong>, Job <strong>JOB-DEMO-001</strong>, Lot <strong>LOT-DEMO-001</strong>, 150 demo QR records ready to scan.</span>
      </div>
    </div>
  );
}
