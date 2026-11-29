'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { memo, useCallback } from 'react';
import {
  LayoutDashboard, Users, Briefcase, Layers, Upload, ShieldCheck,
  Factory, ScanLine, Package, Boxes, GitBranch, BarChart3,
  History, Truck, QrCode
} from 'lucide-react';

/**
 * @typedef {import('react').ComponentType<{ size?: number|string, className?: string, color?: string }>} IconType
 * @typedef {{ label: string, href: string, icon: IconType, comingSoon?: boolean }} NavLinkDef
 * @typedef {{ section: string, items: NavLinkDef[] }} NavSectionDef
 * @typedef {NavLinkDef | NavSectionDef} NavEntry
 * @typedef {{ href: string, label: string, Icon: IconType, active?: boolean, comingSoon?: boolean }} SidebarLinkProps
 */

 /** @type {NavEntry[]} */
const nav = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard },
  {
    section: 'DATA',
    items: [
      { label: 'Clients', href: '/clients', icon: Users },
      { label: 'Jobs', href: '/jobs', icon: Briefcase },
      { label: 'Lots', href: '/lots', icon: Layers },
      { label: 'Uploads', href: '/uploads', icon: Upload },
      { label: 'Validation', href: '/validation', icon: ShieldCheck },
    ]
  },
  {
    section: 'PRODUCTION',
    items: [
      { label: 'Production Runs', href: '/production-runs', icon: Factory },
      { label: 'QR Scanner', href: '/scanner', icon: ScanLine },
      { label: 'Kits', href: '/kits', icon: Package },
      { label: 'Master Boxes', href: '/master-boxes', icon: Boxes },
    ]
  },
  {
    section: 'TRACEABILITY',
    items: [
      { label: 'Search', href: '/traceability', icon: GitBranch },
    ]
  },
  { label: 'Reports', href: '/reports', icon: BarChart3 },
  { label: 'Audit Logs', href: '/audit-logs', icon: History },
  { label: 'Dispatch', href: '/dispatch', icon: Truck, comingSoon: true },
];

/**
 * @param {SidebarLinkProps} props
 */
const SidebarLink = memo(function SidebarLink({ href, label, Icon, active, comingSoon }) {
  if (comingSoon) {
    return (
      <Link href={href} className="sidebar-item coming-soon">
        <Icon size={16} className="sidebar-item-icon" />
        {label}
        <span className="sidebar-badge">Soon</span>
      </Link>
    );
  }
  return (
    <Link href={href} className={`sidebar-item${active ? ' active' : ''}`}>
      <Icon size={16} className="sidebar-item-icon" />
      {label}
    </Link>
  );
});

const SidebarBrand = memo(function SidebarBrand() {
  return (
    <div className="sidebar-brand">
      <div className="sidebar-brand-icon">
        <QrCode size={18} color="#fff" />
      </div>
      <div>
        <div className="sidebar-brand-text">GPay QR</div>
        <div className="sidebar-brand-sub">Kit Management</div>
      </div>
    </div>
  );
});

export default function Sidebar() {
  const pathname = usePathname();

  const closeDrawer = useCallback(() => {
    if (typeof document === 'undefined') return;
    document.querySelector('.app-sidebar')?.classList.remove('open');
    document.querySelector('.sidebar-overlay')?.classList.remove('show');
    document.body.style.overflow = '';
  }, []);

  /**
   * @param {string} href
   */
  const isActive = useCallback((href) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  }, [pathname]);

  return (
    <>
      <div className="sidebar-overlay" onClick={closeDrawer} />
      <aside className="app-sidebar">
      <SidebarBrand />

      <nav className="sidebar-nav" onClick={closeDrawer}>
        {nav.map((item, i) => {
          if ('section' in item) {
            return (
              <div key={i} className="sidebar-section">
                <div className="sidebar-section-label">{item.section}</div>
                {item.items.map(sub => (
                  <SidebarLink key={sub.href} href={sub.href} label={sub.label} Icon={sub.icon} active={isActive(sub.href)} />
                ))}
              </div>
            );
          }
          return (
            <SidebarLink
              key={i}
              href={item.href}
              label={item.label}
              Icon={item.icon}
              active={'comingSoon' in item && item.comingSoon ? undefined : isActive(item.href)}
              comingSoon={'comingSoon' in item ? item.comingSoon : undefined}
            />
          );
        })}
      </nav>

      <div style={{ padding: '14px 16px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
        <span className="live-dot" style={{ width: 6, height: 6 }} />
        <div style={{ fontSize: '11px', color: '#8fa1b9', fontWeight: 600, letterSpacing: '0.04em' }}>
          Prototype v1.0 · No Auth
        </div>
      </div>
    </aside>
    </>
  );
}
