import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const videoId = searchParams.get('id');

  if (!videoId) {
    return NextResponse.json({ error: 'Missing Video ID' }, { status: 400 });
  }

  // 1. Primary Engine: Cobalt Tools API instances (Bypass YouTube bot check)
  const COBALT_APIS = [
    "https://apicobalt.mgytr.top",
    "https://cobaltapi.kittycat.boo",
    "https://api.cobalt.liubquanti.click",
    "https://api.cobalt.blackcat.sweeux.org"
  ];

  for (const apiBase of COBALT_APIS) {
    try {
      console.log(`Attempting Cobalt extraction from: ${apiBase}`);
      const res = await fetch(apiBase, {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          url: `https://www.youtube.com/watch?v=${videoId}`,
          downloadMode: "audio"
        }),
        signal: AbortSignal.timeout(6000) // Timeout fast on slow nodes
      });

      if (res.ok) {
        const data = await res.json();
        if (data.url) {
          console.log(`Cobalt Extraction Success with: ${apiBase}`);
          
          // Remove extension from filename to get clean title
          const title = data.filename 
            ? data.filename.replace(/\.[^/.]+$/, "") 
            : "Unknown Track";

          return NextResponse.json({
            streamUrl: data.url,
            title: title,
            uploader: "YouTube Audio Stream"
          });
        }
      }
    } catch (err: any) {
      console.warn(`Cobalt Extraction Failure with ${apiBase}:`, err.message);
    }
  }

  // 2. Secondary/Fallback Engine: Piped API instances
  const PIPED_APIS = [
    "https://api.piped.private.coffee",
    "https://pipedapi.kavin.rocks"
  ];

  for (const apiBase of PIPED_APIS) {
    try {
      console.log(`Attempting Piped extraction from: ${apiBase}`);
      const res = await fetch(`${apiBase}/streams/${videoId}`, {
        headers: { 'Accept': 'application/json' },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(6000)
      });

      if (res.ok) {
        const data = await res.json();
        const audioStreams = data.audioStreams || [];
        let bestAudio = audioStreams.find((stream: any) => stream.mimeType && stream.mimeType.includes('audio/mp4')) || audioStreams[0];

        if (!bestAudio || !bestAudio.url) {
          const videoStreams = data.videoStreams || [];
          bestAudio = videoStreams.find((stream: any) => stream.mimeType && stream.mimeType.includes('video/mp4')) || videoStreams[0];
        }

        if (bestAudio && bestAudio.url) {
          console.log(`Piped Extraction Success with: ${apiBase}`);
          return NextResponse.json({ 
            streamUrl: bestAudio.url,
            title: data.title || "Unknown Track",
            uploader: data.uploader || "Unknown Artist"
          });
        }
      }
    } catch (err: any) {
      console.warn(`Piped Extraction Failure with ${apiBase}:`, err.message);
    }
  }

  console.error("Zone 1 Extraction Failure: All endpoints failed");
  return NextResponse.json({ 
    error: 'Extraction service failed', 
    details: "All Cobalt and Piped extraction endpoints returned errors or were blocked." 
  }, { status: 500 });
}
