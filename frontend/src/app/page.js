import Link from 'next/link';
import PublicNav from '../components/PublicNav';

// Render via SSR so the storefront homepage serves complete HTML on every request.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'FreshMart Neighbourhood Supermarket | Fresh Groceries & Bulk Enquiries',
  description:
    'FreshMart Neighbourhood Supermarket offers daily fresh produce, weekly home delivery, bulk celebration groceries, and corporate pantry supply. Send an enquiry online.',
};

export default function HomePage() {
  return (
    <div className="page-shell">
      <PublicNav />
      <main id="main-content" className="container" tabIndex={-1}>
        <section className="hero-card" aria-labelledby="hero-heading">
          <div className="hero-grid">
            <div>
              <span className="hero-eyebrow">Your Neighbourhood Fresh Store</span>
              <h1 id="hero-heading">
                Fresh, Local Groceries Delivered to Your Neighbourhood
              </h1>
              <p className="hero-lead">
                Welcome to <strong>FreshMart Neighbourhood Supermarket</strong>. From daily
                farm-fresh fruits and vegetables to bulk household hampers and office pantry
                restocks, our store team prepares every order with care.
              </p>
              <ul className="hero-highlights">
                <li>Same-Day Local Dispatch</li>
                <li>Farm-Direct Produce</li>
                <li>Dedicated Bulk &amp; Corporate Quotes</li>
              </ul>
              <div className="hero-actions">
                <Link href="/enquiry" className="btn btn-white">
                  Submit a Customer Enquiry
                </Link>
                <Link href="/login" className="btn btn-outline-light">
                  Staff CRM Login
                </Link>
              </div>
            </div>

            <figure className="hero-media">
              <img
                src="/images/freshmart-groceries.jpg"
                alt="Fresh colourful fruits and leafy greens displayed in wooden crates inside FreshMart Neighbourhood Supermarket"
                width={1280}
                height={800}
                className="hero-image"
                fetchPriority="high"
              />
            </figure>
          </div>
        </section>

        <section aria-labelledby="services-heading" style={{ marginTop: '2rem' }}>
          <h2 id="services-heading" style={{ color: 'var(--green-900)', marginBottom: '0.25rem' }}>
            How FreshMart Can Help You
          </h2>
          <p className="meta-text" style={{ marginTop: 0 }}>
            Send one quick enquiry online and a FreshMart coordinator will follow up with
            pricing and availability.
          </p>

          <div className="grid-cards">
            <article className="card">
              <span className="service-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11v12m-4 0h7m0 0a2 2 0 1 0 4 0m-4 0a2 2 0 1 1 4 0m2-4-2.5-4.5H15" />
                  <circle cx="7" cy="17" r="2" />
                </svg>
              </span>
              <h3>Weekly Home Delivery</h3>
              <p className="meta-text">
                Schedule recurring neighbourhood deliveries of fresh fruits, vegetables, staples,
                and dairy directly to your doorstep.
              </p>
            </article>

            <article className="card">
              <span className="service-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                  <line x1="12" y1="22.08" x2="12" y2="12" />
                </svg>
              </span>
              <h3>Bulk &amp; Event Orders</h3>
              <p className="meta-text">
                Request custom store pricing for family celebrations, grains, cold beverages, and
                curated festive gift hampers.
              </p>
            </article>

            <article className="card">
              <span className="service-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
              </span>
              <h3>Corporate Pantry Supply</h3>
              <p className="meta-text">
                Partner with FreshMart for dependable monthly office coffee, healthy snacks,
                beverages, and cleaning essentials.
              </p>
            </article>
          </div>
        </section>

        <section className="cta-banner" aria-labelledby="cta-heading">
          <div>
            <h2 id="cta-heading" style={{ margin: '0 0 0.25rem', color: 'var(--green-900)' }}>
              Need a Custom Quote or Weekly Basket?
            </h2>
            <p className="meta-text" style={{ margin: 0 }}>
              Share your items and preferred contact method—no customer account required.
            </p>
          </div>
          <Link href="/enquiry" className="btn">
            Send Customer Enquiry
          </Link>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <div>
            <strong>FreshMart Neighbourhood Supermarket</strong> &middot; Open Daily 7:00 AM &ndash;
            10:00 PM
          </div>
          <div className="footer-links">
            <Link href="/">Home</Link>
            <Link href="/enquiry">Customer Enquiry</Link>
            <Link href="/login">Staff Portal</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
