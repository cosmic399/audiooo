import { redirect } from 'next/navigation';
import { AnalyticsDashboard } from '@/components/AnalyticsDashboard';
import { getConsolidatedAnalytics } from '@/lib/analytics';
import { getAdminCredentials, getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }

  const [analytics, creds] = await Promise.all([
    getConsolidatedAnalytics('ALL'),
    Promise.resolve(getAdminCredentials()),
  ]);

  return (
    <AnalyticsDashboard
      initialData={analytics}
      username={session.username}
      syncToken={creds.syncToken}
      usingDefaultPassword={creds.usingDefaultPassword}
      usingDefaultSyncToken={creds.usingDefaultSyncToken}
    />
  );
}
