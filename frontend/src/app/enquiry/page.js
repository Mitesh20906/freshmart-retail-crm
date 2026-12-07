import PublicNav from '../../components/PublicNav';
import EnquiryForm from '../../components/EnquiryForm';

// Pre-rendered statically (SSG) for fast load times and SEO indexing.
export const metadata = {
  title: 'Submit Customer Enquiry',
  description:
    'Contact FreshMart Neighbourhood Supermarket for bulk grocery quotes, home delivery schedules, and store enquiries.',
};

export default function PublicEnquiryPage() {
  const publicApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  return (
    <>
      <PublicNav />
      <main id="main-content" className="narrow-container" tabIndex={-1}>
        <h1 style={{ color: 'var(--green-900)', marginBottom: '0.4rem' }}>
          Customer Enquiry
        </h1>
        <p className="meta-text">
          Have a question about bulk grocery pricing, home delivery, or FreshMart loyalty
          memberships? Fill out the form below and our team will reach out.
        </p>

        <EnquiryForm apiUrl={publicApiUrl} />
      </main>
      <footer className="site-footer">
        FreshMart Neighbourhood Supermarket &middot; Public Customer Enquiry
      </footer>
    </>
  );
}
