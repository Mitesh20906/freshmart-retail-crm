import { redirect } from 'next/navigation';
import UsersClient from '../../../components/UsersClient';
import { getServerSession } from '../../../lib/auth-server';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Staff Management',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function StaffManagementPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/login?reason=expired');
  }

  if (session.user.role !== 'ADMIN') {
    redirect('/dashboard');
  }

  return <UsersClient user={session.user} />;
}
