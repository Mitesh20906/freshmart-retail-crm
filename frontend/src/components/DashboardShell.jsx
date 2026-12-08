'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiRequest } from '../lib/csrf-client';
import { formatRole } from '../lib/format';
import NotificationBell from './NotificationBell';

export default function DashboardShell({
  user,
  title,
  headerAction = null,
  notificationRefreshKey = 0,
  onNotificationsChanged,
  children,
}) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const roleLabel = formatRole(user?.role);
  const showRoleSuffix =
    roleLabel && !String(user?.name || '').toLowerCase().includes(roleLabel.toLowerCase());

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await apiRequest('/api/session/logout', { method: 'POST' });
    } finally {
      window.location.assign('/login');
    }
  }

  return (
    <div className="crm-layout">
      <a href="#dashboard-main" className="skip-link visually-hidden">
        Skip to dashboard content
      </a>

      <aside
        id="crm-sidebar"
        className={`crm-sidebar ${sidebarOpen ? 'is-open' : ''}`}
        aria-label="CRM Navigation"
      >
        <Link href="/dashboard" className="crm-sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            FM
          </span>
          <span>FreshMart CRM</span>
        </Link>

        <nav aria-label="Dashboard">
          <ul className="crm-sidebar-nav">
            <li>
              <Link
                href="/dashboard"
                className="crm-sidebar-link"
                aria-current={
                  pathname === '/dashboard' || pathname.startsWith('/dashboard/leads/')
                    ? 'page'
                    : undefined
                }
                onClick={() => setSidebarOpen(false)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="3" width="6" height="4" rx="1" />
                  <path d="M9 12h6" />
                  <path d="M9 16h6" />
                </svg>
                <span>Leads &amp; Pipeline</span>
              </Link>
            </li>

            {user?.role === 'ADMIN' && (
              <li>
                <Link
                  href="/dashboard/users"
                  className="crm-sidebar-link"
                  aria-current={pathname === '/dashboard/users' ? 'page' : undefined}
                  onClick={() => setSidebarOpen(false)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  <span>Staff Management</span>
                </Link>
              </li>
            )}

            <li>
              <Link href="/" className="crm-sidebar-link" onClick={() => setSidebarOpen(false)}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
                <span>Public Storefront</span>
              </Link>
            </li>
          </ul>
        </nav>

        <div className="crm-sidebar-footer">
          <div>
            <strong>{user?.name}</strong>
            <div style={{ color: '#bbf7d0', fontSize: '0.8rem' }}>{roleLabel}</div>
          </div>
          <button
            type="button"
            className="btn btn-white btn-sm"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            {loggingOut ? 'Signing out...' : 'Log Out'}
          </button>
        </div>
      </aside>

      <div className="crm-main-column">
        <header className="crm-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm crm-mobile-menu-btn"
              aria-expanded={sidebarOpen}
              aria-controls="crm-sidebar"
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              {sidebarOpen ? 'Close Menu' : 'Menu'}
            </button>
            <h1 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--green-900)' }}>
              {title}
            </h1>
          </div>

          <div className="crm-topbar-actions">
            {headerAction}
            <NotificationBell
              refreshKey={notificationRefreshKey}
              onNotificationsChanged={onNotificationsChanged}
            />
            <span className="meta-text crm-user-badge">
              Signed in as <strong>{user?.name}</strong>
              {showRoleSuffix ? ` (${roleLabel})` : ''}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm crm-mobile-logout"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Signing out...' : 'Log Out'}
            </button>
          </div>
        </header>

        <main id="dashboard-main" className="crm-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
