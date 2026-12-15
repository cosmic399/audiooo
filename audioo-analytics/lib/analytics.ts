import 'server-only';
import { loadAllStoredData } from './db';
import { ConsolidatedAnalytics, IngestPlaylistSummary, StoredMetricRow } from './types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function getConsolidatedAnalytics(
  requestedProfile = 'ALL'
): Promise<ConsolidatedAnalytics> {
  const raw = await loadAllStoredData();

  const profileSet = new Set<string>();
  raw.devices.forEach((d) => profileSet.add(d.profileId));
  raw.metrics.forEach((m) => profileSet.add(m.profileId));
  raw.events.forEach((e) => profileSet.add(e.profileId));

  const profiles = Array.from(profileSet).sort();
  const selectedProfile =
    requestedProfile === 'ALL' || profileSet.has(requestedProfile)
      ? requestedProfile
      : 'ALL';

  const events =
    selectedProfile === 'ALL'
      ? raw.events
      : raw.events.filter((e) => e.profileId === selectedProfile);

  const metrics =
    selectedProfile === 'ALL'
      ? raw.metrics
      : raw.metrics.filter((m) => m.profileId === selectedProfile);

  // Enrich every known device with latest played track + listen totals
  const nowMs = Date.now();
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
  const eventsByDev = new Map<string, typeof raw.events>();
  for (const ev of raw.events) {
    const arr = eventsByDev.get(ev.profileId);
    if (arr) arr.push(ev);
    else eventsByDev.set(ev.profileId, [ev]);
  }
  const metricsByDev = new Map<string, typeof raw.metrics>();
  for (const m of raw.metrics) {
    const arr = metricsByDev.get(m.profileId);
    if (arr) arr.push(m);
    else metricsByDev.set(m.profileId, [m]);
  }

  const deviceMap = new Map(raw.devices.map((d) => [d.profileId, d]));
  const enrichedAllDevices = Array.from(profileSet).map((pid) => {
    const base = deviceMap.get(pid);
    const devEvents = eventsByDev.get(pid) ?? [];
    const devMetrics = metricsByDev.get(pid) ?? [];
    const latestEv = devEvents[0]; // already sorted newest first
    const latestMet = [...devMetrics].sort((a, b) => b.lastListenedMs - a.lastListenedMs)[0];
    const listenSec = devMetrics.reduce((s, m) => s + m.totalListenSec, 0);
    return {
      profileId: pid,
      deviceName: base?.deviceName || 'Android Device',
      appVersion: base?.appVersion || '1.6.x',
      downloadsCount: base?.downloadsCount ?? 0,
      playlistsCount: base?.playlistsCount ?? 0,
      playlistsJson: base?.playlistsJson ?? [],
      lastSyncAtMs: base?.lastSyncAtMs ?? latestEv?.createdAtMs ?? latestMet?.lastListenedMs ?? nowMs,
      lastTrackTitle: latestEv?.title || latestMet?.title,
      lastTrackArtist: latestEv?.artist || latestMet?.artist,
      totalListenSec: listenSec,
      totalEvents: devEvents.length,
    };
  }).sort((a, b) => b.lastSyncAtMs - a.lastSyncAtMs);

  const devices =
    selectedProfile === 'ALL'
      ? enrichedAllDevices
      : enrichedAllDevices.filter((d) => d.profileId === selectedProfile);

  const activeDevices24h = enrichedAllDevices.filter((d) => d.lastSyncAtMs >= cutoff24h).length;

  // Merge metrics across selected profiles per trackId if ALL is active
  const trackMap = new Map<string, StoredMetricRow>();
  for (const m of metrics) {
    const existing = trackMap.get(m.trackId);
    if (!existing) {
      trackMap.set(m.trackId, { ...m });
    } else {
      existing.playCount += m.playCount;
      existing.completeCount += m.completeCount;
      existing.skipCount += m.skipCount;
      existing.totalListenSec += m.totalListenSec;
      existing.affinityScore = Number(
        ((existing.affinityScore + m.affinityScore) / 2 + Math.max(existing.affinityScore, m.affinityScore) * 0.5).toFixed(2)
      );
      existing.lastListenedMs = Math.max(existing.lastListenedMs, m.lastListenedMs);
    }
  }
  const mergedTracks = Array.from(trackMap.values());

  const totalListenSec = mergedTracks.reduce((a, b) => a + b.totalListenSec, 0);
  const totalPlays = mergedTracks.reduce((a, b) => a + b.playCount, 0);
  const totalCompletes = mergedTracks.reduce((a, b) => a + b.completeCount, 0);
  const totalSkips = mergedTracks.reduce((a, b) => a + b.skipCount, 0);
  const decisionDenom = totalCompletes + totalSkips;
  const completionRatePct =
    decisionDenom > 0 ? Math.round((totalCompletes / decisionDenom) * 100) : 0;
  const earlySkipRatePct =
    totalPlays > 0 ? Math.round((totalSkips / totalPlays) * 100) : 0;

  // Hourly & Weekday distributions + Speed & Breakdown
  const hourly = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}h`,
    events: 0,
    musicEvents: 0,
    podcastFastEvents: 0,
  }));

  const weekday = DAYS.map((day) => ({ day, events: 0, minutes: 0 }));
  const speedMap = new Map<string, number>();
  const eventBreakdown: Record<string, number> = {};
  let speedSum = 0;

  for (const ev of events) {
    const hr = Math.max(0, Math.min(23, Number(ev.hourOfDay) || 0));
    hourly[hr].events += 1;
    if ((ev.speed || 1) >= 1.35 || ev.durationSec > 1500) {
      hourly[hr].podcastFastEvents += 1;
    } else {
      hourly[hr].musicEvents += 1;
    }

    const d = new Date(ev.createdAtMs || Date.now());
    const wd = weekday[d.getDay()];
    if (wd) {
      wd.events += 1;
      if (ev.eventType === 'listen_tick') wd.minutes += 0.5;
    }

    const sKey = `${Number(ev.speed || 1).toFixed(2).replace(/\.00$/, '.0')}x`;
    speedMap.set(sKey, (speedMap.get(sKey) ?? 0) + 1);
    speedSum += Number(ev.speed || 1);

    eventBreakdown[ev.eventType] = (eventBreakdown[ev.eventType] ?? 0) + 1;
  }

  let peakHour = 0;
  let peakVal = -1;
  for (const h of hourly) {
    if (h.events > peakVal) {
      peakVal = h.events;
      peakHour = h.hour;
    }
  }

  const speedBuckets = Array.from(speedMap.entries())
    .sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))
    .map(([speedLabel, count]) => ({
      speedLabel,
      events: count,
      pct: events.length > 0 ? Math.round((count / events.length) * 100) : 0,
    }));

  // Duration segments based on event telemetry + track durations
  const trackDurById = new Map<string, number>();
  for (const ev of events) {
    if (ev.durationSec > 0) trackDurById.set(ev.trackId, ev.durationSec);
  }
  const seg = {
    short: { tracks: 0, listenSec: 0 },
    mix: { tracks: 0, listenSec: 0 },
    long: { tracks: 0, listenSec: 0 },
  };
  for (const t of mergedTracks) {
    const dur = trackDurById.get(t.trackId) ?? 240;
    if (dur > 1500) {
      seg.long.tracks += 1;
      seg.long.listenSec += t.totalListenSec;
    } else if (dur > 360) {
      seg.mix.tracks += 1;
      seg.mix.listenSec += t.totalListenSec;
    } else {
      seg.short.tracks += 1;
      seg.short.listenSec += t.totalListenSec;
    }
  }

  const durationSegments = [
    { label: 'Standard Tracks', sublabel: 'Under 6m (100% cached)', ...seg.short },
    { label: 'Extended Mixes', sublabel: '6m – 25m (100% cached)', ...seg.mix },
    { label: 'Long Podcasts', sublabel: 'Over 25m (Sliding window)', ...seg.long },
  ];

  // Top Artists
  const artistMap = new Map<
    string,
    { artist: string; tracks: number; plays: number; listenSec: number; affinitySum: number }
  >();
  for (const t of mergedTracks) {
    const cur = artistMap.get(t.artist) ?? {
      artist: t.artist,
      tracks: 0,
      plays: 0,
      listenSec: 0,
      affinitySum: 0,
    };
    cur.tracks += 1;
    cur.plays += t.playCount;
    cur.listenSec += t.totalListenSec;
    cur.affinitySum += t.affinityScore;
    artistMap.set(t.artist, cur);
  }
  const topArtists = Array.from(artistMap.values())
    .map((a) => ({
      artist: a.artist,
      tracks: a.tracks,
      plays: a.plays,
      listenSec: a.listenSec,
      avgAffinity: Number((a.affinitySum / Math.max(1, a.tracks)).toFixed(2)),
    }))
    .sort((a, b) => b.listenSec - a.listenSec || b.avgAffinity - a.avgAffinity)
    .slice(0, 8);

  const topTracks = [...mergedTracks]
    .sort((a, b) => b.affinityScore - a.affinityScore || b.totalListenSec - a.totalListenSec)
    .slice(0, 25);

  const skippedTracks = [...mergedTracks]
    .filter((t) => t.skipCount > 0)
    .sort((a, b) => b.skipCount - a.skipCount || a.affinityScore - b.affinityScore)
    .slice(0, 10);

  const downloadsCount = devices.reduce((sum, d) => sum + d.downloadsCount, 0);
  const playlists: IngestPlaylistSummary[] = devices.flatMap((d) => d.playlistsJson ?? []);

  return {
    storageMode: raw.storageMode,
    profiles,
    selectedProfile,
    devices,
    kpis: {
      activeDevicesCount: enrichedAllDevices.length,
      activeDevices24h,
      totalListenSec,
      totalPlays,
      totalCompletes,
      totalSkips,
      completionRatePct,
      earlySkipRatePct,
      avgSpeed: events.length > 0 ? Number((speedSum / events.length).toFixed(2)) : 1.0,
      uniqueTracks: mergedTracks.length,
      totalEvents: events.length,
      downloadsCount,
      peakHour,
    },
    hourlyDistribution: hourly,
    weekdayDistribution: weekday.map((w) => ({ ...w, minutes: Math.round(w.minutes) })),
    speedBuckets,
    durationSegments,
    topTracks,
    skippedTracks,
    topArtists,
    eventBreakdown,
    recentEvents: events.slice(0, 60),
    playlists,
  };
}
