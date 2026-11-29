'use client';
import { memo, useState } from 'react';

/**
 * Lightweight SVG Donut Chart with interactive legend.
 * @param {{
 *   segments: Array<{ label: string, value: number, color: string }>,
 *   centerLabel?: string,
 *   centerValue?: string | number,
 *   loading?: boolean,
 *   size?: number,
 * }} props
 */
export const DonutChart = memo(function DonutChart({
  segments = [],
  centerLabel = 'Total',
  centerValue,
  loading = false,
  size = 152,
}) {
  const [hovered, setHovered] = useState(null);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 20, padding: '8px 0' }}>
        <div className="skeleton" style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1, 2, 3].map(i => <div key={i} className="skeleton skeleton-text" />)}
        </div>
      </div>
    );
  }

  const total = segments.reduce((sum, s) => sum + (s.value || 0), 0);
  const stroke = 18;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const cx = size / 2;
  const cy = size / 2;

  let offset = 0;
  const arcs = segments.map((seg, idx) => {
    const val = seg.value || 0;
    const pct = total > 0 ? val / total : 0;
    const dash = pct * circ;
    const arc = { ...seg, idx, pct, dash, offset };
    offset += dash;
    return arc;
  });

  const activeSeg = hovered !== null ? arcs[hovered] : null;
  const displayValue = activeSeg
    ? activeSeg.value.toLocaleString()
    : (centerValue !== undefined ? centerValue : total.toLocaleString());
  const displayLabel = activeSeg ? activeSeg.label : centerLabel;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--border)"
            strokeWidth={stroke}
          />
          {total > 0 && arcs.map((a) => (
            a.value > 0 ? (
              <circle
                key={a.label}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={a.color}
                strokeWidth={hovered === a.idx ? stroke + 4 : stroke}
                strokeDasharray={`${Math.max(0, a.dash - 1.5)} ${circ}`}
                strokeDashoffset={-a.offset}
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{ transition: 'stroke-width .15s, opacity .15s', opacity: hovered !== null && hovered !== a.idx ? 0.45 : 1, cursor: 'pointer' }}
                onMouseEnter={() => setHovered(a.idx)}
                onMouseLeave={() => setHovered(null)}
              />
            ) : null
          ))}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            textAlign: 'center',
            padding: 16,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
            {displayValue}
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 3 }}>
            {displayLabel}
          </div>
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {arcs.map((a) => (
          <div
            key={a.label}
            onMouseEnter={() => setHovered(a.idx)}
            onMouseLeave={() => setHovered(null)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '5px 8px',
              borderRadius: 8,
              cursor: 'pointer',
              background: hovered === a.idx ? 'var(--bg-secondary)' : 'transparent',
              transition: 'background .15s',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: a.color, flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>{a.label}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ fontSize: 13.5, fontWeight: 800 }}>{(a.value || 0).toLocaleString()}</span>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', minWidth: 38, textAlign: 'right' }}>
                {(a.pct * 100).toFixed(1)}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

/**
 * Lightweight SVG Grouped Bar Chart for daily production throughput.
 * @param {{
 *   items: Array<{ date: string, kits_created: number, kits_completed: number, master_boxes?: number }>,
 *   loading?: boolean,
 * }} props
 */
export const ThroughputBarChart = memo(function ThroughputBarChart({ items = [], loading = false }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (loading) {
    return <div className="skeleton" style={{ height: 196, borderRadius: 12 }} />;
  }

  if (!items || items.length === 0) {
    return (
      <div style={{ height: 196, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        No production throughput data recorded yet.
      </div>
    );
  }

  const W = 520;
  const H = 190;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const maxVal = Math.max(
    4,
    ...items.map(d => Math.max(d.kits_created || 0, d.kits_completed || 0))
  );
  const yTicks = [0, Math.round(maxVal / 2), maxVal];
  const groupW = chartW / items.length;
  const barW = Math.max(6, Math.min(18, (groupW - 10) / 2));

  const formatDay = (iso) => {
    const parts = String(iso).split('-');
    return parts.length === 3 ? `${parts[1]}/${parts[2]}` : iso;
  };

  const active = hoveredIdx !== null ? items[hoveredIdx] : null;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--text-secondary)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: '#3b82f6' }} /> Kits Started
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: '#16a34a' }} /> Kits Completed
          </span>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', minHeight: 18 }}>
          {active
            ? `${active.date}: ${active.kits_created} started · ${active.kits_completed} completed · ${active.master_boxes ?? 0} boxes`
            : 'Hover a day for details'}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {yTicks.map((t) => {
          const y = padT + chartH - (t / maxVal) * chartH;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)">
                {t}
              </text>
            </g>
          );
        })}

        {items.map((d, i) => {
          const gx = padL + i * groupW + groupW / 2;
          const hCreated = ((d.kits_created || 0) / maxVal) * chartH;
          const hCompleted = ((d.kits_completed || 0) / maxVal) * chartH;
          const isHover = hoveredIdx === i;

          return (
            <g
              key={d.date}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHover && (
                <rect
                  x={padL + i * groupW + 2}
                  y={padT}
                  width={Math.max(4, groupW - 4)}
                  height={chartH}
                  rx={4}
                  fill="var(--bg-secondary)"
                />
              )}
              <rect
                x={gx - barW - 1.5}
                y={padT + chartH - hCreated}
                width={barW}
                height={Math.max(2, hCreated)}
                rx={3}
                fill="#3b82f6"
                opacity={hoveredIdx !== null && !isHover ? 0.55 : 1}
              />
              <rect
                x={gx + 1.5}
                y={padT + chartH - hCompleted}
                width={barW}
                height={Math.max(2, hCompleted)}
                rx={3}
                fill="#16a34a"
                opacity={hoveredIdx !== null && !isHover ? 0.55 : 1}
              />
              <text
                x={gx}
                y={H - 8}
                textAnchor="middle"
                fontSize="10"
                fontWeight={isHover ? '700' : '500'}
                fill={isHover ? 'var(--text)' : 'var(--text-muted)'}
              >
                {formatDay(d.date)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
});
