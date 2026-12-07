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
    <>
      <PublicNav />
      <main id="main-content" className="narrow-container" tabIndex={-1}>
        <LoginForm sessionExpired={sessionExpired} />
      </main>
    </>
  );
}
