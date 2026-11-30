'use client';
import { useState, useEffect, useCallback } from 'react';
import { History, ChevronLeft, ChevronRight } from 'lucide-react';
import { getAuditLogs } from '@/services/api';
import { useToast } from '@/components/ui/Toast';

/**
 * @typedef {Object} AuditLog
 * @property {string|number} id
 * @property {string} event_type
 * @property {string} [entity_reference]
 * @property {string} [entity_type]
 * @property {string} [description]
 * @property {string} [status]
 * @property {string} [created_at]
 */
/**
 * @typedef {Object} AuditListData
 * @property {AuditLog[]} items
 * @property {number} page
 * @property {number} total_pages
 * @property {number} total
 */

const EVENT_TYPES = ['ALL','QR_SCANNED','KIT_COMPLETED','MASTER_BOX_CREATED','FILE_UPLOADED','VALIDATION_COMPLETED','PRODUCTION_STARTED','PRODUCTION_RUN_CREATED','CLIENT_CREATED','JOB_CREATED','LOT_CREATED'];

export default function AuditLogsPage() {
  const [data, setData] = useState(/** @type {AuditListData | null} */ (null));
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const load = useCallback((/** @type {number} */ p = 1, /** @type {string} */ f = filter, /** @type {string} */ s = search) => {
    setLoading(true);
    getAuditLogs({ event_type: f === 'ALL' ? undefined : f, search: s || undefined, page: p, page_size: 50 })
      .then(setData).catch(/** @param {Error} e */ (e) => addToast(e.message, 'error')).finally(() => setLoading(false));
  }, [filter, search, addToast]);

  useEffect(() => { load(1, filter, search); }, [load, filter, search]);

  const handleFilter = (/** @type {string} */ f) => { setFilter(f); setPage(1); load(1, f, search); };
  const handleSearch = (/** @type {React.FormEvent} */ e) => { e.preventDefault(); setPage(1); load(1, filter, search); };

  const statusColor = { SUCCESS: 'badge-success', REJECTED: 'badge-danger', WARNING: 'badge-warning', ERROR: 'badge-danger' };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Audit Logs</h1>
        <p className="page-subtitle">Full system event history for all operations</p>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <form onSubmit={handleSearch} style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <input className="input" placeholder="Search QR code, reference…" value={search}
            onChange={e => setSearch(e.target.value)} />
          <button type="submit" className="btn btn-secondary" style={{ flexShrink: 0 }}>Search</button>
        </form>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EVENT_TYPES.slice(0, 8).map(t => (
            <button key={t} onClick={() => handleFilter(t)}
              className={`btn btn-sm ${filter === t ? 'btn-primary' : 'btn-secondary'}`}>
              {t === 'ALL' ? 'All Events' : t.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div>{[1,2,3,4,5].map(i => <div key={i} className="skeleton skeleton-text" style={{ marginBottom: 12, height: 44 }} />)}</div>
      ) : !data || data.total === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><History size={28} /></div>
          <div className="empty-state-title">No Audit Events</div>
          <div className="empty-state-desc">Events will appear here as you use the system.</div>
        </div>
      ) : (
        <>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Event</th><th>Reference</th><th>Entity Type</th><th>Description</th><th>Status</th><th>Time</th></tr>
              </thead>
              <tbody>
                {data.items.map(log => (
                  <tr key={log.id}>
                    <td style={{ fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap' }}>{log.event_type.replace(/_/g, ' ')}</td>
                    <td className="font-mono text-sm">{log.entity_reference || '—'}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{log.entity_type || '—'}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{log.description || '—'}</td>
                    <td><span className={`badge ${statusColor[log.status] || 'badge-neutral'}`}>{log.status || '—'}</span></td>
                    <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{log.created_at ? new Date(log.created_at).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
            <span>Page {data.page} of {data.total_pages} · {data.total.toLocaleString()} events</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => { setPage(p => p-1); load(page-1); }}><ChevronLeft size={14}/></button>
              <button className="btn btn-secondary btn-sm" disabled={page >= data.total_pages} onClick={() => { setPage(p => p+1); load(page+1); }}><ChevronRight size={14}/></button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
