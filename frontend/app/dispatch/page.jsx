'use client';
import { Truck } from 'lucide-react';

/**
 * Dispatch placeholder — no API data; no hooks to fix.
 * Kept as typed JSX with identical UI.
 */

export default function DispatchPage() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <div style={{ textAlign: 'center', padding: '64px 32px' }}>
        <div style={{ width: 80, height: 80, borderRadius: 20, background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
          <Truck size={40} color="var(--text-muted)" />
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>Dispatch</h1>
        <p style={{ fontSize: 16, color: 'var(--text-secondary)', maxWidth: 380, margin: '0 auto 8px' }}>
          Dispatch module is coming soon.
        </p>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 380, margin: '0 auto' }}>
          This section will handle outbound tracking, shipping labels, and delivery management for completed master boxes.
        </p>
        <div style={{ marginTop: 32, display: 'inline-flex', padding: '8px 20px', background: 'var(--warning-bg)', border: '1.5px solid var(--warning-border)', borderRadius: 20, fontSize: 13, fontWeight: 600, color: 'var(--warning)' }}>
          🚧 Coming Soon
        </div>
      </div>
    </div>
  );
}
