import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getConsolidatedAnalytics } from '@/lib/analytics';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const profile = request.nextUrl.searchParams.get('profile') || 'ALL';
  const format = request.nextUrl.searchParams.get('format') || 'json';
  const data = await getConsolidatedAnalytics(profile);

  if (format === 'csv') {
    const header = 'track_id,title,artist,plays,completes,early_skips,listen_sec,affinity_score';
    const rows = data.topTracks.map((t) =>
      [
        t.trackId,
        `"${t.title.replace(/"/g, '""')}"`,
        `"${t.artist.replace(/"/g, '""')}"`,
        t.playCount,
        t.completeCount,
        t.skipCount,
        t.totalListenSec,
        t.affinityScore,
      ].join(',')
    );
    return new NextResponse([header, ...rows].join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="audiooo-analytics-${profile}.csv"`,
      },
    });
  }

  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="audiooo-analytics-${profile}.json"`,
    },
  });
}
