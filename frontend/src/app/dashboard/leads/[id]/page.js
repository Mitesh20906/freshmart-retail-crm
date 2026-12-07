import { redirect } from 'next/navigation';
import LeadDetailClient from '../../../../components/LeadDetailClient';
import { getServerSession } from '../../../../lib/auth-server';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Lead Details',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function LeadDetailPage({ params }) {
  const session = await getServerSession();
  if (!session) {
    redirect('/login?reason=expired');
  }

  const { id } = await params;

  return <LeadDetailClient user={session.user} leadId={id} />;
}
