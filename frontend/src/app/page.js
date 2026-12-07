import Link from 'next/link';
import PublicNav from '../components/PublicNav';
import BackendStatus from '../components/BackendStatus';

// Use SSR so the public homepage renders complete HTML on every request
// and includes live backend connectivity status.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'FreshMart Neighbourhood Supermarket | Fresh Groceries & Bulk Enquiries',
  description:
    'Visit FreshMart Neighbourhood Supermarket for fresh produce, weekly home delivery, bulk family orders, and corporate pantry supply. Submit an enquiry online.',
};

async function checkBackendHealth(apiUrl) {
  try {
    const response = await fetch(`${apiUrl}/api/health`, {
      cache: 'no-store',
    });
    const payload = await response.json();

    if (!response.ok || !payload.success) {
      return {
        connected: false,
        httpStatus: response.status,
        message: payload.message || 'Backend returned an error',
        timestamp: null,
      };
    }

    return {
      connected: true,
      httpStatus: response.status,
      message: payload.message,
      timestamp: payload.data?.timestamp || null,
    };
  } catch {
    return {
      connected: false,
      httpStatus: null,
      message: `Unable to connect to backend at ${apiUrl}`,
      timestamp: null,
    };
  }
}

export default async function HomePage() {
  const serverApiUrl = process.env.API_URL || 'http://localhost:5000';
  const publicApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const initialStatus = await checkBackendHealth(serverApiUrl);

  return (
    <>
      <PublicNav />
      <main id="main-content" className="container" tabIndex={-1}>
        <section className="hero-card">
          <h1>Fresh, Local Groceries Delivered to Your Neighbourhood</h1>
          <p>
            Welcome to <strong>FreshMart Neighbourhood Supermarket</strong>. Whether you need
            weekly organic produce boxes, bulk groceries for family celebrations, or monthly
            office pantry supplies, our store team is ready to help.
          </p>
          <div className="hero-actions">
            <Link href="/enquiry" className="btn btn-white">
              Submit a Customer Enquiry
            </Link>
            <Link href="/login" className="btn btn-outline-light">
              Staff CRM Login
            </Link>
          </div>
        </section>

        <section aria-labelledby="services-heading" style={{ marginTop: '1.75rem' }}>
          <h2 id="services-heading" style={{ color: 'var(--green-900)', marginBottom: '0.5rem' }}>
            How FreshMart Can Help You
          </h2>
          <div className="grid-cards">
            <article className="card">
              <h3>Weekly Home Delivery</h3>
              <p className="meta-text">
                Schedule recurring neighbourhood deliveries of fresh fruits, vegetables, and
                dairy straight from our store.
              </p>
            </article>
            <article className="card">
              <h3>Bulk &amp; Event Orders</h3>
              <p className="meta-text">
                Request custom quotes for rice, cooking oil, beverages, and festive gift
                hampers at competitive store pricing.
              </p>
            </article>
            <article className="card">
              <h3>Corporate Pantry Supply</h3>
              <p className="meta-text">
                Partner with FreshMart for reliable monthly office snacks, coffee, and
                household essentials.
              </p>
            </article>
          </div>
        </section>

        <BackendStatus initialStatus={initialStatus} apiUrl={publicApiUrl} />
      </main>
      <footer className="site-footer">
        FreshMart Neighbourhood Supermarket &middot; Retail Lead &amp; CRM Portal
      </footer>
    </>
  );
}
