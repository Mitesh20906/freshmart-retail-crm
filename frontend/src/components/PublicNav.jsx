'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function PublicNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>
      <div className="site-header-inner">
        <Link href="/" className="brand-link">
          <span className="brand-mark" aria-hidden="true">
            FM
          </span>
          <span>
            <span>FreshMart Supermarket</span>
            <span className="brand-sub">Neighbourhood Grocery &amp; Bulk Supply</span>
          </span>
        </Link>

        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="public-primary-menu"
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          {menuOpen ? 'Close Menu' : 'Menu'}
        </button>

        <nav aria-label="Primary">
          <ul
            id="public-primary-menu"
            className={`public-nav-list ${menuOpen ? 'is-open' : ''}`}
          >
            <li>
              <Link
                href="/"
                className="public-nav-link"
                aria-current={pathname === '/' ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/enquiry"
                className="public-nav-link public-nav-cta"
                aria-current={pathname === '/enquiry' ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                Submit Enquiry
              </Link>
            </li>
            <li>
              <Link
                href="/login"
                className="public-nav-link"
                aria-current={pathname === '/login' ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                Staff Login
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
