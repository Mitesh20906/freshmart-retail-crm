'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { apiRequest } from '../lib/csrf-client';

export default function DashboardShell({ user, title, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await apiRequest('/api/session/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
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
                Leads &amp; Pipeline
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
                  Staff Management
                </Link>
              </li>
            )}
            <li>
              <Link href="/" className="crm-sidebar-link" onClick={() => setSidebarOpen(false)}>
                Public Storefront
              </Link>
            </li>
          </ul>
        </nav>

        <div className="crm-sidebar-footer">
          <div>
            <strong>{user?.name}</strong>
            <div style={{ color: '#bbf7d0', fontSize: '0.8rem' }}>{user?.role}</div>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm crm-mobile-menu-btn"
              aria-expanded={sidebarOpen}
              aria-controls="crm-sidebar"
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              {sidebarOpen ? 'Close Menu' : 'Menu'}
            </button>
            <h1 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--green-900)' }}>
              {title}
            </h1>
          </div>

          <div className="meta-text">
            Signed in as <strong>{user?.name}</strong> ({user?.role})
          </div>
        </header>

        <main id="dashboard-main" className="crm-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
