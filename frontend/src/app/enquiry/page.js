import PublicNav from '../../components/PublicNav';
import EnquiryForm from '../../components/EnquiryForm';

// Pre-rendered statically (SSG) for fast load times and SEO indexing.
export const metadata = {
  title: 'Submit Customer Enquiry',
  description:
    'Contact FreshMart Neighbourhood Supermarket for bulk grocery quotes, home delivery schedules, and store enquiries.',
};

export default function PublicEnquiryPage() {
  return (
    <div className="page-shell">
      <PublicNav />
      <main id="main-content" className="narrow-container" tabIndex={-1}>
        <h1 style={{ color: 'var(--green-900)', margin: '0 0 0.45rem' }}>
          Customer Enquiry
        </h1>
        <p className="meta-text" style={{ marginTop: 0 }}>
          Ask about bulk grocery quotes, weekly neighbourhood delivery, or corporate pantry
          supplies. No customer account is needed.
        </p>

        <EnquiryForm apiUrl="" />
      </main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div>
            <strong>FreshMart Neighbourhood Supermarket</strong> &middot; Store Enquiry Desk
          </div>
          <div className="footer-links">
            <a href="/">Back to Home</a>
            <a href="/login">Staff Portal</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
