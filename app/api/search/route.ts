import { NextRequest, NextResponse } from 'next/server';
import { searchYouTube } from '@/lib/youtube';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q');

  if (!query || !query.trim()) {
    return NextResponse.json({ error: 'Missing query parameter q' }, { status: 400 });
  }

  try {
    const videos = await searchYouTube(query.trim());
    return NextResponse.json({ videos });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to search YouTube.';
    console.error('[API /search] Error:', message);
    return NextResponse.json(
      {
        error: 'Search service failed',
        details: message,
      },
      { status: 500 }
    );
  }
}
