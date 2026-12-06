import { NextRequest, NextResponse } from 'next/server';
import { extractVideoId, resolveAudioStream } from '@/lib/youtube';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const rawId = request.nextUrl.searchParams.get('id');
  const refresh = request.nextUrl.searchParams.get('refresh') === '1';

  if (!rawId) {
    return NextResponse.json({ error: 'Missing Video ID (id parameter)' }, { status: 400 });
  }

  const videoId = extractVideoId(rawId);
  if (!videoId) {
    return NextResponse.json({ error: 'Invalid YouTube Video ID or URL' }, { status: 400 });
  }

  try {
    const resolved = await resolveAudioStream(videoId, refresh);
    return NextResponse.json({
      id: resolved.id,
      streamUrl: `/api/proxy?id=${encodeURIComponent(resolved.id)}`,
      title: resolved.title,
      uploader: resolved.uploader,
      duration: resolved.duration,
      thumbnail: resolved.thumbnail,
      mimeType: resolved.mimeType,
      engine: resolved.engine,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to resolve audio stream for this video.';
    console.error('[API /stream] Error:', message);
    return NextResponse.json(
      {
        error: 'Audio extraction failed',
        details: message,
      },
      { status: 500 }
    );
  }
}
