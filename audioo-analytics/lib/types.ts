export type ListeningEventType =
  | 'play_start'
  | 'listen_tick'
  | 'complete'
  | 'skip_early'
  | 'download'
  | 'playlist_add';

export interface IngestEventItem {
  clientEventId?: string;
  trackId: string;
  title: string;
  artist: string;
  eventType: ListeningEventType | string;
  positionSec: number;
  durationSec: number;
  speed: number;
  hourOfDay: number;
  createdAtMs: number;
}

export interface IngestMetricItem {
  trackId: string;
  title: string;
  artist: string;
  playCount: number;
  completeCount: number;
  skipCount: number;
  totalListenSec: number;
  affinityScore: number;
  lastListenedMs: number;
}

export interface IngestPlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  isDownloadsFolder?: boolean;
}

export interface DeviceRecord {
  profileId: string;
  deviceName: string;
  appVersion: string;
  downloadsCount: number;
  playlistsCount: number;
  playlistsJson?: IngestPlaylistSummary[];
  lastSyncAtMs: number;
  lastTrackTitle?: string;
  lastTrackArtist?: string;
  totalListenSec?: number;
  totalEvents?: number;
}

export interface IngestPayload {
  profileId: string;
  deviceName?: string;
  appVersion?: string;
  downloadsCount?: number;
  playlists?: IngestPlaylistSummary[];
  events?: IngestEventItem[];
  songMetrics?: IngestMetricItem[];
}

export interface StoredEventRow extends IngestEventItem {
  id: string;
  profileId: string;
}

export interface StoredMetricRow extends IngestMetricItem {
  profileId: string;
}

export interface ConsolidatedAnalytics {
  storageMode: 'postgres' | 'supabase' | 'local-file';
  profiles: string[];
  selectedProfile: string;
  devices: DeviceRecord[];
  kpis: {
    activeDevicesCount: number;
    activeDevices24h: number;
    totalListenSec: number;
    totalPlays: number;
    totalCompletes: number;
    totalSkips: number;
    completionRatePct: number;
    earlySkipRatePct: number;
    avgSpeed: number;
    uniqueTracks: number;
    totalEvents: number;
    downloadsCount: number;
    peakHour: number;
  };
  hourlyDistribution: Array<{
    hour: number;
    label: string;
    events: number;
    musicEvents: number;
    podcastFastEvents: number;
  }>;
  weekdayDistribution: Array<{
    day: string;
    events: number;
    minutes: number;
  }>;
  speedBuckets: Array<{
    speedLabel: string;
    events: number;
    pct: number;
  }>;
  durationSegments: Array<{
    label: string;
    sublabel: string;
    tracks: number;
    listenSec: number;
  }>;
  topTracks: StoredMetricRow[];
  skippedTracks: StoredMetricRow[];
  topArtists: Array<{
    artist: string;
    tracks: number;
    plays: number;
    listenSec: number;
    avgAffinity: number;
  }>;
  eventBreakdown: Record<string, number>;
  recentEvents: StoredEventRow[];
  playlists: IngestPlaylistSummary[];
}
