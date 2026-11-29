'use client';
import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard, Users, Briefcase, Layers, Upload, ShieldCheck,
  Factory, ScanLine, Package, Boxes, GitBranch, BarChart3,
  History, Search, Sun, Moon, CornerDownLeft,
} from 'lucide-react';
import { useTheme } from '@/components/ui/ThemeProvider';

/**
 * @typedef {import('react').ComponentType<{ size?: number|string, className?: string, color?: string }>} IconType
 * @typedef {{ label: string, hint: string, href: string, icon: IconType, keys: string }} PageDef
 * @typedef {{ id: string, group: string, label: string, hint: string, icon: IconType, run: () => void }} PaletteItemDef
 * @typedef {{ item: PaletteItemDef, selected: boolean, onHover: () => void, onSelect: () => void }} PaletteRowProps
 */

 /** @type {PageDef[]} */
const PAGES = [
  { label: 'Dashboard', hint: 'Overview & KPIs', href: '/', icon: LayoutDashboard, keys: 'home overview stats' },
  { label: 'Clients', hint: 'Manage clients', href: '/clients', icon: Users, keys: 'client customer' },
  { label: 'Jobs', hint: 'Jobs per client', href: '/jobs', icon: Briefcase, keys: 'job' },
  { label: 'Lots', hint: 'Lots per job', href: '/lots', icon: Layers, keys: 'lot batch' },
  { label: 'Uploads', hint: 'Upload & preview files', href: '/uploads', icon: Upload, keys: 'upload file excel csv' },
  { label: 'Validation', hint: 'Inspect validation results', href: '/validation', icon: ShieldCheck, keys: 'validate errors duplicate' },
  { label: 'Production Runs', hint: 'Configure runs', href: '/production-runs', icon: Factory, keys: 'production run moq' },
  { label: 'QR Scanner', hint: 'Operator scan mode', href: '/scanner', icon: ScanLine, keys: 'scan operator' },
  { label: 'Kits', hint: 'Assembled kits', href: '/kits', icon: Package, keys: 'kit assembly' },
  { label: 'Master Boxes', hint: 'Boxes & master QRs', href: '/master-boxes', icon: Boxes, keys: 'box master' },
  { label: 'Traceability', hint: 'Search QR / Kit / Box', href: '/traceability', icon: GitBranch, keys: 'trace search history' },
  { label: 'Reports', hint: 'Summaries & exports', href: '/reports', icon: BarChart3, keys: 'report' },
  { label: 'Audit Logs', hint: 'System event history', href: '/audit-logs', icon: History, keys: 'audit log events' },
];

const RECENT_KEY = 'gpay-palette-recents';

/**
 * @returns {string[]}
 */
function loadRecents() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); }
  catch { return []; }
}

export function openPalette() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('gpay:open-palette'));
}

/**
 * @param {PaletteRowProps} props
 */
const PaletteRow = memo(function PaletteRow({ item, selected, onHover, onSelect }) {
  const Icon = item.icon;
  return (
    <button
      className={`palette-item${selected ? ' selected' : ''}`}
      onMouseEnter={onHover}
      onClick={onSelect}
    >
      <span className="palette-item-icon"><Icon size={15} /></span>
      <span className="palette-item-label">{item.label}</span>
      <span className="palette-item-hint">{item.hint}</span>
      {selected && <CornerDownLeft size={13} className="palette-enter" />}
    </button>
  );
});

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  /** @type {[string[], import('react').Dispatch<import('react').SetStateAction<string[]>>]} */
  const [recents, setRecents] = useState([]);
  const inputRef = useRef(null);
  const router = useRouter();
  const { theme, toggle } = useTheme();

  const close = useCallback(() => setOpen(false), []);

  const saveRecent = useCallback((/** @type {string} */ q) => {
    const next = [q, ...loadRecents().filter(r => r !== q)].slice(0, 6);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setRecents(loadRecents());
        setOpen(o => !o);
        setQuery('');
        setCursor(0);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onOpen = () => { setRecents(loadRecents()); setOpen(true); setQuery(''); setCursor(0); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('gpay:open-palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('gpay:open-palette', onOpen);
    };
  }, []);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 30); }, [open]);

  const q = query.trim().toLowerCase();

  /** @type {PageDef[]} */
  const pageHits = useMemo(() => PAGES.filter(p =>
    !q || p.label.toLowerCase().includes(q) || p.keys.includes(q) || p.hint.toLowerCase().includes(q)
  ).slice(0, 7), [q]);

  /** @type {PaletteItemDef[]} */
  const items = useMemo(() => {
    /** @type {PaletteItemDef[]} */
    const list = [];
    const trimmed = query.trim();
    if (trimmed) {
      list.push({
        id: `trace:${trimmed}`,
        group: 'Trace',
        label: `Trace “${trimmed}”`,
        hint: 'QR / Kit / Box in traceability',
        icon: Search,
        run: () => {
          saveRecent(trimmed);
          router.push(`/traceability?q=${encodeURIComponent(trimmed)}`);
        },
      });
    }
    pageHits.forEach(p => list.push({
      id: `go:${p.href}`, group: 'Go to',
      label: p.label, hint: p.hint, icon: p.icon,
      run: () => router.push(p.href),
    }));
    if (!trimmed) {
      list.push({
        id: 'action:theme', group: 'Actions',
        label: `Switch to ${theme === 'light' ? 'dark' : 'light'} mode`,
        hint: 'Toggle theme', icon: theme === 'light' ? Moon : Sun,
        run: () => toggle(),
      });
      recents.forEach(r => list.push({
        id: `recent:${r}`, group: 'Recent traces',
        label: r, hint: 'Trace again', icon: History,
        run: () => router.push(`/traceability?q=${encodeURIComponent(r)}`),
      }));
    }
    return list;
  }, [query, pageHits, recents, theme, router, toggle, saveRecent]);

  useEffect(() => { setCursor(0); }, [query]);

  const onKeyDown = useCallback((/** @type {import('react').KeyboardEvent<HTMLInputElement>} */ e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter' && items[cursor]) {
      e.preventDefault();
      const it = items[cursor];
      close();
      setTimeout(() => it.run(), 30);
    }
  }, [items, cursor, close]);

  const onSelectItem = useCallback((/** @type {PaletteItemDef} */ it) => {
    close();
    setTimeout(() => it.run(), 30);
  }, [close]);

  if (!open) return null;

  let lastGroup = null;
  return (
    <div className="palette-overlay" onClick={close}>
      <div className="palette" onClick={e => e.stopPropagation()}>
        <div className="palette-input-row">
          <Search size={17} color="var(--text-muted)" />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Type a command or paste a QR / Kit / Box code…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd className="palette-kbd">esc</kbd>
        </div>
        <div className="palette-list">
          {items.length === 0 && (
            <div className="palette-empty">No matches. Press Enter to trace “{query.trim()}”.</div>
          )}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <div key={it.id}>
                {header && <div className="palette-group">{header}</div>}
                <PaletteRow
                  item={it}
                  selected={i === cursor}
                  onHover={() => setCursor(i)}
                  onSelect={() => onSelectItem(it)}
                />
              </div>
            );
          })}
        </div>
        <div className="palette-footer">
          <span><kbd>↑↓</kbd> navigate</span>
          <span><kbd>↵</kbd> select</span>
          <span><kbd>⌘K</kbd> toggle</span>
        </div>
      </div>
    </div>
  );
}
