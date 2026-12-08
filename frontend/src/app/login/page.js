import Link from 'next/link';
import { redirect } from 'next/navigation';
import PublicNav from '../../components/PublicNav';
import LoginForm from '../../components/LoginForm';
import { getServerSession } from '../../lib/auth-server';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Staff Login',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function LoginPage({ searchParams }) {
  const session = await getServerSession();
  if (session) {
    redirect('/dashboard');
  }

  const resolvedParams = await searchParams;
  const sessionExpired = resolvedParams?.reason === 'expired';

  return (
    <div className="page-shell">
      <PublicNav />
      <main id="main-content" className="auth-container" tabIndex={-1}>
        <LoginForm sessionExpired={sessionExpired} />
      </main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div>FreshMart Neighbourhood Supermarket &middot; Staff CRM Portal</div>
          <div className="footer-links">
            <Link href="/">Home</Link>
            <Link href="/enquiry">Customer Enquiry</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
