import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const playlistId = searchParams.get('list') || searchParams.get('id');

  if (!playlistId) {
    return NextResponse.json({ error: 'Missing playlist ID (list parameter)' }, { status: 400 });
  }

  const PIPED_PLAYLIST_APIS = [
    "https://api.piped.private.coffee",
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.synack.icu",
    "https://piped-api.garudalinux.org"
  ];

  for (const apiBase of PIPED_PLAYLIST_APIS) {
    try {
      console.log(`Attempting playlist fetch on Piped: ${apiBase}/playlists/${playlistId}`);
      const res = await fetch(`${apiBase}/playlists/${playlistId}`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(8000)
      });

      if (res.ok) {
        const data = await res.json();
        const rawVideos = data.videos || [];
        
        const tracks = rawVideos.map((item: any) => {
          // Extract videoId from item.url (e.g. /watch?v=dQw4w9WgXcQ)
          const videoIdMatch = item.url ? item.url.match(/[?&]v=([^&#]+)/) : null;
          const videoId = videoIdMatch ? videoIdMatch[1] : item.videoId;

          return {
            id: videoId,
            title: item.title || 'Unknown Title',
            artist: item.uploaderName || item.uploader || 'Unknown Artist',
            thumbnail: item.thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            duration: item.duration || 0
          };
        }).filter((track: any) => track.id);

        if (tracks.length > 0) {
          console.log(`Playlist Fetch Success with Piped: ${apiBase}. Found ${tracks.length} tracks.`);
          return NextResponse.json({
            playlistName: data.name || 'YouTube Mix',
            tracks: tracks
          });
        }
      }
    } catch (err: any) {
      console.warn(`Playlist Fetch Failure with Piped ${apiBase}:`, err.message);
    }
  }

  // Fallback: If Piped playlist scraping is blocked or fails, return an empty array or direct error message
  console.error("Zone 4 Playlist Fetch Failure: All endpoints failed");
  return NextResponse.json({
    error: 'Playlist service failed',
    details: 'All Piped API playlist endpoints returned errors or timed out.'
  }, { status: 500 });
}
