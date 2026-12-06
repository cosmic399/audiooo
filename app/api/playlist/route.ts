import { NextRequest, NextResponse } from 'next/server';
import { getYouTubePlaylist } from '@/lib/youtube';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const playlistId =
    request.nextUrl.searchParams.get('list') ||
    request.nextUrl.searchParams.get('id');

  if (!playlistId || !playlistId.trim()) {
    return NextResponse.json({ error: 'Missing playlist ID (list parameter)' }, { status: 400 });
  }

  try {
    const data = await getYouTubePlaylist(playlistId.trim());
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to load YouTube playlist.';
    console.error('[API /playlist] Error:', message);
    return NextResponse.json(
      {
        error: 'Playlist service failed',
        details: message,
      },
      { status: 500 }
    );
  }
}
