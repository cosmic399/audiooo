import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return NextResponse.json({ error: 'Missing query parameter q' }, { status: 400 });
  }

  const PIPED_SEARCH_APIS = [
    "https://api.piped.private.coffee",
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.synack.icu",
    "https://piped-api.garudalinux.org"
  ];

  for (const apiBase of PIPED_SEARCH_APIS) {
    try {
      console.log(`Attempting search query resolution on Piped: ${apiBase}`);
      const res = await fetch(`${apiBase}/search?q=${encodeURIComponent(query)}&filter=videos`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(6000)
      });

      if (res.ok) {
        const data = await res.json();
        // Piped search returns { items: Array<{ type: 'stream', title, url, uploaderName, duration, ... }> }
        // The URL in items has format "/watch?v=videoId"
        const items = data.items || [];
        const videos = items
          .filter((item: any) => item.type === 'stream')
          .map((item: any) => {
            // Extract videoId from item.url (e.g. /watch?v=dQw4w9WgXcQ)
            const videoIdMatch = item.url ? item.url.match(/[?&]v=([^&#]+)/) : null;
            const videoId = videoIdMatch ? videoIdMatch[1] : null;

            return {
              id: videoId || item.videoId, // Some instances map directly or through URL
              title: item.title || 'Unknown Title',
              artist: item.uploaderName || 'Unknown Artist',
              duration: item.duration || 0
            };
          })
          .filter((video: any) => video.id);

        if (videos.length > 0) {
          console.log(`Search Resolution Success with Piped: ${apiBase}`);
          return NextResponse.json({ videos });
        }
      }
    } catch (err: any) {
      console.warn(`Search Resolution Failure with Piped ${apiBase}:`, err.message);
    }
  }

  // Fallback / error message if all fail
  console.error("Zone 3 Search Resolution Failure: All search endpoints failed");
  return NextResponse.json({
    error: 'Search service failed',
    details: 'All Piped search endpoints returned errors or timed out.'
  }, { status: 500 });
}
