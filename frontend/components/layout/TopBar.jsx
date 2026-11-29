'use client';
import { usePathname } from 'next/navigation';
import { Sun, Moon, Search, Menu, X } from 'lucide-react';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTheme } from '@/components/ui/ThemeProvider';
import Link from 'next/link';

/**
 * @typedef {{ label: string, href: string }} Crumb
 * @typedef {Record<string, string>} BreadcrumbMap
 */

/** @type {BreadcrumbMap} */
const breadcrumbMap = {
  '/': 'Dashboard',
  '/clients': 'Clients',
  '/jobs': 'Jobs',
  '/lots': 'Lots',
  '/uploads': 'Uploads',
  '/validation': 'Validation',
  '/production-runs': 'Production Runs',
  '/scanner': 'QR Scanner',
  '/kits': 'Kits',
  '/master-boxes': 'Master Boxes',
  '/traceability': 'Traceability',
  '/reports': 'Reports',
  '/audit-logs': 'Audit Logs',
  '/dispatch': 'Dispatch',
};

/**
 * @param {boolean} [force]
 */
export function toggleSidebar(force) {
  if (typeof document === 'undefined') return;
  const bar = document.querySelector('.app-sidebar');
  const overlay = document.querySelector('.sidebar-overlay');
  if (!bar) return;
  const open = force !== undefined ? force : !bar.classList.contains('open');
  bar.classList.toggle('open', open);
  if (overlay) overlay.classList.toggle('show', open);
  document.body.style.overflow = open ? 'hidden' : '';
}

export default function TopBar() {
  const { theme, toggle } = useTheme();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => { setDrawerOpen(false); toggleSidebar(false); }, [pathname]);

  const onHamburger = useCallback(() => {
    setDrawerOpen((prev) => {
      const next = !prev;
      toggleSidebar(next);
      return next;
    });
  }, []);

  /** @type {Crumb[]} */
  const crumbs = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    /** @type {Crumb[]} */
    const list = [{ label: 'Home', href: '/' }];
    let path = '';
    for (const seg of segments) {
      path += `/${seg}`;
      list.push({ label: breadcrumbMap[path] || seg.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), href: path });
    }
    return list;
  }, [pathname]);

  const openPalette = useCallback(() => {
    window.dispatchEvent(new CustomEvent('gpay:open-palette'));
  }, []);

  return (
    <header className="app-topbar">
      <button className="topbar-icon-btn hamburger-btn" onClick={onHamburger} aria-label="Toggle navigation">
        {drawerOpen ? <X size={18} /> : <Menu size={18} />}
      </button>

      <div className="breadcrumb" style={{ flex: 1, minWidth: 0 }}>
        {crumbs.map((c, i) => (
          <span key={c.href} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {i > 0 && <span className="breadcrumb-sep">/</span>}
            {i === crumbs.length - 1
              ? <span className="breadcrumb-current">{c.label}</span>
              : <Link href={c.href}>{c.label}</Link>
            }
          </span>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="system-live"><span className="live-dot" /> System Live</span>

        <button
          className="topbar-search"
          onClick={openPalette}
          style={{ cursor: 'pointer', fontFamily: 'inherit' }}
        >
          <Search size={14} />
          <span>Search QR / Kit / Box…</span>
          <kbd>⌘K</kbd>
        </button>

        <button
          onClick={toggle}
          className="topbar-icon-btn"
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>

        <div className="avatar-op" title="Prototype Operator">OP</div>
      </div>
    </header>
  );
}
