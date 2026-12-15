import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { ingestPhoneBatch } from '@/lib/db';

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = Date.now();
  const sampleTracks = [
    { id: 'nx01', title: 'NEXUS OVERDRIVE (Cyber Mix)', artist: 'Dezmo // Tokyo', dur: 214, speed: 1.0 },
    { id: 'pod1', title: 'Systems Design — Sliding Cache 2h Podcast', artist: 'Systems FM', dur: 7200, speed: 1.75 },
    { id: 'chrm', title: 'Chrome Heartbeat', artist: 'Vespera', dur: 192, speed: 1.0 },
    { id: 'rain', title: 'Acid Rain on Shibuya Glass', artist: 'Neko Logic', dur: 263, speed: 1.25 },
  ];

  const events = [
    { clientEventId: `seed_${now}_1`, trackId: 'nx01', title: sampleTracks[0].title, artist: sampleTracks[0].artist, eventType: 'play_start', positionSec: 0, durationSec: 214, speed: 1.0, hourOfDay: 22, createdAtMs: now - 600_000 },
    { clientEventId: `seed_${now}_2`, trackId: 'nx01', title: sampleTracks[0].title, artist: sampleTracks[0].artist, eventType: 'complete', positionSec: 214, durationSec: 214, speed: 1.0, hourOfDay: 22, createdAtMs: now - 380_000 },
    { clientEventId: `seed_${now}_3`, trackId: 'pod1', title: sampleTracks[1].title, artist: sampleTracks[1].artist, eventType: 'play_start', positionSec: 0, durationSec: 7200, speed: 1.75, hourOfDay: 9, createdAtMs: now - 300_000 },
    { clientEventId: `seed_${now}_4`, trackId: 'pod1', title: sampleTracks[1].title, artist: sampleTracks[1].artist, eventType: 'listen_tick', positionSec: 1840, durationSec: 7200, speed: 1.75, hourOfDay: 9, createdAtMs: now - 120_000 },
    { clientEventId: `seed_${now}_5`, trackId: 'chrm', title: sampleTracks[2].title, artist: sampleTracks[2].artist, eventType: 'skip_early', positionSec: 11, durationSec: 192, speed: 1.0, hourOfDay: 14, createdAtMs: now - 60_000 },
    { clientEventId: `seed_${now}_6`, trackId: 'rain', title: sampleTracks[3].title, artist: sampleTracks[3].artist, eventType: 'download', positionSec: 0, durationSec: 263, speed: 1.25, hourOfDay: 21, createdAtMs: now - 30_000 },
  ];

  const songMetrics = [
    { trackId: 'nx01', title: sampleTracks[0].title, artist: sampleTracks[0].artist, playCount: 8, completeCount: 7, skipCount: 0, totalListenSec: 1620, affinityScore: 31.5, lastListenedMs: now - 380_000 },
    { trackId: 'pod1', title: sampleTracks[1].title, artist: sampleTracks[1].artist, playCount: 3, completeCount: 1, skipCount: 0, totalListenSec: 3900, affinityScore: 24.0, lastListenedMs: now - 120_000 },
    { trackId: 'rain', title: sampleTracks[3].title, artist: sampleTracks[3].artist, playCount: 4, completeCount: 3, skipCount: 0, totalListenSec: 940, affinityScore: 20.5, lastListenedMs: now - 30_000 },
    { trackId: 'chrm', title: sampleTracks[2].title, artist: sampleTracks[2].artist, playCount: 5, completeCount: 1, skipCount: 3, totalListenSec: 240, affinityScore: 2.0, lastListenedMs: now - 60_000 },
  ];

  const result = await ingestPhoneBatch({
    profileId: 'pixel-main',
    deviceName: 'Android Phone (Sample Seed)',
    appVersion: '1.6.0',
    downloadsCount: 6,
    playlists: [
      { id: '__downloads__', name: 'Downloads', trackCount: 6, isDownloadsFolder: true },
      { id: 'night-drive', name: 'Night Drive', trackCount: 9 },
    ],
    events,
    songMetrics,
  });

  return NextResponse.json({ ok: true, ...result });
}
