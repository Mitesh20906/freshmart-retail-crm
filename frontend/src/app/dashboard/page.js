import { redirect } from 'next/navigation';
import DashboardClient from '../../components/DashboardClient';
import { getServerSession } from '../../lib/auth-server';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'CRM Dashboard',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function DashboardPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/login?reason=expired');
  }

  return <DashboardClient user={session.user} />;
}
