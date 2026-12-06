import { NextRequest } from 'next/server';
import { extractVideoId, invalidateStreamCache, resolveAudioStream } from '@/lib/youtube';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function fetchUpstream(
  videoId: string,
  rangeHeader: string | null,
  signal: AbortSignal,
  forceRefresh = false
) {
  const resolved = await resolveAudioStream(videoId, forceRefresh);
  const headers: Record<string, string> = { ...resolved.headers };
  if (rangeHeader) {
    headers['Range'] = rangeHeader;
  }

  const upstreamRes = await fetch(resolved.url, {
    headers,
    signal,
    cache: 'no-store',
  });

  return { upstreamRes, resolved };
}

export async function GET(request: NextRequest) {
  const rawId = request.nextUrl.searchParams.get('id');
  const videoId = rawId ? extractVideoId(rawId) : null;

  if (!videoId) {
    return new Response(JSON.stringify({ error: 'Invalid or missing Video ID' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rangeHeader = request.headers.get('range');

  try {
    let { upstreamRes, resolved } = await fetchUpstream(videoId, rangeHeader, request.signal, false);

    // If URL expired or upstream rejected, purge cache and retry once
    if (upstreamRes.status === 403 || upstreamRes.status === 410) {
      await upstreamRes.body?.cancel().catch(() => {});
      invalidateStreamCache(videoId);
      ({ upstreamRes, resolved } = await fetchUpstream(videoId, rangeHeader, request.signal, true));
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return new Response(
        JSON.stringify({ error: `Upstream returned ${upstreamRes.status}` }),
        { status: upstreamRes.status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const resHeaders = new Headers();
    resHeaders.set('Content-Type', upstreamRes.headers.get('content-type') || resolved.mimeType || 'audio/mp4');
    resHeaders.set('Accept-Ranges', 'bytes');
    resHeaders.set('Cache-Control', 'no-store');

    const contentLength = upstreamRes.headers.get('content-length');
    if (contentLength) resHeaders.set('Content-Length', contentLength);

    const contentRange = upstreamRes.headers.get('content-range');
    if (contentRange) resHeaders.set('Content-Range', contentRange);

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: resHeaders,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return new Response(null, { status: 499 });
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error('[API /proxy] Stream proxy error:', message);
    return new Response(
      JSON.stringify({ error: 'Proxy stream failed', details: message }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

export async function HEAD(request: NextRequest) {
  const rawId = request.nextUrl.searchParams.get('id');
  const videoId = rawId ? extractVideoId(rawId) : null;
  if (!videoId) {
    return new Response(null, { status: 400 });
  }
  try {
    const resolved = await resolveAudioStream(videoId, false);
    const headers = new Headers();
    headers.set('Content-Type', resolved.mimeType || 'audio/mp4');
    headers.set('Accept-Ranges', 'bytes');
    if (resolved.contentLength) {
      headers.set('Content-Length', String(resolved.contentLength));
    }
    return new Response(null, { status: 200, headers });
  } catch {
    return new Response(null, { status: 500 });
  }
}
