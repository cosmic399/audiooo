import { NextRequest, NextResponse } from 'next/server';
import { extractVideoId, getRelatedTracks } from '@/lib/youtube';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const rawId = request.nextUrl.searchParams.get('id');
  const videoId = rawId ? extractVideoId(rawId) : null;

  if (!videoId) {
    return NextResponse.json({ error: 'Missing or invalid Video ID' }, { status: 400 });
  }

  try {
    const videos = await getRelatedTracks(videoId);
    return NextResponse.json({ videos });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to retrieve related tracks.';
    console.error('[API /related] Error:', message);
    return NextResponse.json(
      {
        error: 'Related tracks lookup failed',
        details: message,
      },
      { status: 500 }
    );
  }
}
