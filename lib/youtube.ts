import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
import { YtDlp, helpers as ytDlpHelpers } from 'ytdlp-nodejs';

export interface YouTubeTrackItem {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
}

export interface ResolvedStream {
  id: string;
  url: string;
  headers: Record<string, string>;
  mimeType: string;
  contentLength?: number;
  title: string;
  uploader: string;
  duration: number;
  thumbnail: string;
  engine: 'yt-dlp' | 'youtubei';
  expiresAt: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RawYtNode {
  type?: string;
  content_id?: string;
  id?: string;
  video_id?: string;
  title?: { text?: string } | string;
  author?: { name?: string };
  short_byline?: { text?: string };
  long_byline?: { text?: string };
  duration?: { seconds?: number; text?: string };
  thumbnails?: Array<{ url?: string }>;
  thumbnail?: Array<{ url?: string }>;
  content_image?: {
    image?: Array<{ url?: string }>;
    overlays?: Array<{ badges?: Array<{ text?: string }> }>;
  };
  metadata?: {
    title?: { text?: string };
    metadata?: {
      metadata_rows?: Array<{
        metadata_parts?: Array<{ text?: { text?: string } }>;
      }>;
    };
  };
}

interface YtDlpFormat {
  format_id?: string | number;
  vcodec?: string;
  acodec?: string;
  url?: string;
  protocol?: string;
  ext?: string;
  abr?: number;
  filesize?: number;
  filesize_approx?: number;
  http_headers?: Record<string, unknown>;
}

interface YtDlpVideoInfo {
  id?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  duration?: number;
  thumbnail?: string;
  is_live?: boolean;
  formats?: YtDlpFormat[];
  entries?: Array<{
    id?: string;
    title?: string;
    uploader?: string;
    channel?: string;
    duration?: number;
  }>;
}

const STREAM_TTL_MS = 25 * 60 * 1000;
const META_TTL_MS = 15 * 60 * 1000;

const streamCache = new Map<string, ResolvedStream>();
const inflightStreams = new Map<string, Promise<ResolvedStream>>();
const searchCache = new Map<string, CacheEntry<YouTubeTrackItem[]>>();
const playlistCache = new Map<
  string,
  CacheEntry<{ playlistName: string; tracks: YouTubeTrackItem[] }>
>();
const relatedCache = new Map<string, CacheEntry<YouTubeTrackItem[]>>();

let innertubePromise: Promise<Innertube> | null = null;
let ytdlpInstance: YtDlp | null = null;
let ytdlpInitPromise: Promise<YtDlp> | null = null;
let evalConfigured = false;

function configureYoutubeJsEval() {
  if (evalConfigured) return;
  evalConfigured = true;
  Platform.shim.eval = async (data) => {
    return vm.runInNewContext(`(function() { ${data.output} })()`, {
      URL,
      URLSearchParams,
      encodeURIComponent,
      decodeURIComponent,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
      Math,
      Date,
      RegExp,
      JSON,
      Array,
      Object,
      String,
      Number,
      Boolean,
      Error,
      TypeError,
      RangeError,
      Uint8Array,
      atob,
      btoa,
    });
  };
}

export async function getInnertube(): Promise<Innertube> {
  if (!innertubePromise) {
    configureYoutubeJsEval();
    innertubePromise = Innertube.create({
      cache: new UniversalCache(false),
      generate_session_locally: true,
      retrieve_player: true,
    }).catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

async function getYtDlp(): Promise<YtDlp> {
  if (ytdlpInstance) return ytdlpInstance;
  if (!ytdlpInitPromise) {
    ytdlpInitPromise = (async () => {
      const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
      const localBin = path.join(process.cwd(), 'node_modules', 'ytdlp-nodejs', 'bin', binName);
      const instance = fs.existsSync(localBin) ? new YtDlp({ binaryPath: localBin }) : new YtDlp();

      const ok = await instance.checkInstallationAsync({ ffmpeg: false }).catch(() => false);
      if (!ok) {
        const downloadedPath = await ytDlpHelpers.downloadYtDlp();
        const refreshed = new YtDlp({ binaryPath: downloadedPath });
        ytdlpInstance = refreshed;
        return refreshed;
      }
      ytdlpInstance = instance;
      return instance;
    })().catch((err) => {
      ytdlpInitPromise = null;
      throw err;
    });
  }
  return ytdlpInitPromise;
}

export function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname === 'youtu.be') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
    if (idx >= 0 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
      return parts[idx + 1];
    }
  } catch {
    return null;
  }
  return null;
}

function parseDurationText(text?: string | null): number {
  if (!text) return 0;
  const clean = text.trim();
  if (!/^\d+(?::\d{1,2})+$/.test(clean)) return 0;
  const parts = clean.split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function getBestThumbnail(id: string, item?: RawYtNode): string {
  const thumbs =
    item?.thumbnails || item?.thumbnail || item?.content_image?.image || [];
  if (Array.isArray(thumbs) && thumbs.length > 0 && thumbs[0]?.url) {
    return thumbs[0].url;
  }
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

function normalizeTrackItem(raw: unknown): YouTubeTrackItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as RawYtNode;

  if (item.type === 'LockupView') {
    const id = item.content_id || item.id;
    if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;
    const titleText =
      item.metadata?.title?.text ||
      (typeof item.title === 'object' ? item.title?.text : item.title) ||
      'Unknown Track';
    const artist =
      item.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text?.text ||
      'YouTube Audio';
    const badges = item.content_image?.overlays?.[0]?.badges;
    const durText = Array.isArray(badges)
      ? badges.find((b) => typeof b?.text === 'string' && b.text.includes(':'))?.text
      : undefined;
    return {
      id,
      title: titleText,
      artist,
      duration: parseDurationText(durText),
      thumbnail: getBestThumbnail(id, item),
    };
  }

  const id = item.video_id || item.id;
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;
  const title =
    (typeof item.title === 'object' ? item.title?.text : item.title) || 'Unknown Track';
  const artist =
    item.author?.name ||
    item.short_byline?.text ||
    item.long_byline?.text ||
    'YouTube Audio';
  const duration =
    typeof item.duration?.seconds === 'number'
      ? item.duration.seconds
      : parseDurationText(item.duration?.text);

  return {
    id,
    title,
    artist,
    duration,
    thumbnail: getBestThumbnail(id, item),
  };
}

export async function searchYouTube(query: string): Promise<YouTubeTrackItem[]> {
  const key = query.trim().toLowerCase();
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const yt = await getInnertube();
  const res = await yt.search(query, { type: 'video' });
  const rawVideos = res.videos || res.results || [];
  const videos: YouTubeTrackItem[] = [];
  const seen = new Set<string>();

  for (const item of rawVideos) {
    const normalized = normalizeTrackItem(item);
    if (normalized && !seen.has(normalized.id)) {
      seen.add(normalized.id);
      videos.push(normalized);
      if (videos.length >= 15) break;
    }
  }

  if (videos.length > 0) {
    searchCache.set(key, { value: videos, expiresAt: Date.now() + META_TTL_MS });
  }
  return videos;
}

export async function getYouTubePlaylist(
  listId: string
): Promise<{ playlistName: string; tracks: YouTubeTrackItem[] }> {
  const cached = playlistCache.get(listId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const yt = await getInnertube();
    const pl = await yt.getPlaylist(listId);
    const items = pl.videos || pl.items || [];
    const tracks: YouTubeTrackItem[] = [];
    const seen = new Set<string>();

    for (const item of items) {
      const normalized = normalizeTrackItem(item);
      if (normalized && !seen.has(normalized.id)) {
        seen.add(normalized.id);
        tracks.push(normalized);
      }
    }

    if (tracks.length > 0) {
      const result = {
        playlistName: pl.info?.title || 'YouTube Playlist',
        tracks,
      };
      playlistCache.set(listId, { value: result, expiresAt: Date.now() + META_TTL_MS });
      return result;
    }
  } catch (err) {
    console.warn(
      '[YouTube] Innertube playlist fallback to yt-dlp:',
      err instanceof Error ? err.message : String(err)
    );
  }

  const ytdlp = await getYtDlp();
  const info = (await ytdlp.getInfoAsync(`https://www.youtube.com/playlist?list=${listId}`, {
    flatPlaylist: true,
  })) as unknown as YtDlpVideoInfo;

  const entries = (Array.isArray(info?.entries) ? info.entries : []).slice(0, 50);
  const tracks: YouTubeTrackItem[] = entries
    .filter((e): e is NonNullable<typeof e> & { id: string } =>
      Boolean(e?.id && /^[a-zA-Z0-9_-]{11}$/.test(e.id))
    )
    .map((e) => ({
      id: e.id,
      title: e.title || 'Unknown Track',
      artist: e.uploader || e.channel || 'YouTube Audio',
      duration: typeof e.duration === 'number' ? Math.round(e.duration) : 0,
      thumbnail: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
    }));

  if (tracks.length === 0) {
    throw new Error('Playlist returned no playable tracks.');
  }

  const result = {
    playlistName: info?.title || 'YouTube Mix',
    tracks,
  };
  playlistCache.set(listId, { value: result, expiresAt: Date.now() + META_TTL_MS });
  return result;
}

export async function getRelatedTracks(videoId: string): Promise<YouTubeTrackItem[]> {
  const cached = relatedCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const yt = await getInnertube();
  const info = await yt.getInfo(videoId);
  const feed = info.watch_next_feed || [];
  const tracks: YouTubeTrackItem[] = [];
  const seen = new Set<string>([videoId]);

  for (const item of feed) {
    const normalized = normalizeTrackItem(item);
    if (normalized && !seen.has(normalized.id)) {
      seen.add(normalized.id);
      tracks.push(normalized);
      if (tracks.length >= 10) break;
    }
  }

  if (tracks.length > 0) {
    relatedCache.set(videoId, { value: tracks, expiresAt: Date.now() + META_TTL_MS });
  }
  return tracks;
}

function pickBestAudioFormat(formats: YtDlpFormat[]): YtDlpFormat | null {
  const audioOnly = formats.filter(
    (f) => f && f.vcodec === 'none' && f.acodec && f.acodec !== 'none' && f.url
  );
  const directHttps = audioOnly.filter(
    (f) => f.protocol === 'https' || f.protocol === 'http'
  );
  const pool = directHttps.length > 0 ? directHttps : audioOnly;
  if (pool.length === 0) return null;

  const itag140 = pool.find((f) => String(f.format_id) === '140');
  if (itag140) return itag140;

  const m4aSorted = pool
    .filter((f) => f.ext === 'm4a')
    .sort((a, b) => (b.abr || 0) - (a.abr || 0));
  if (m4aSorted.length > 0) return m4aSorted[0];

  const sorted = [...pool].sort((a, b) => (b.abr || 0) - (a.abr || 0));
  return sorted[0];
}

function mimeFromFormat(ext?: string, acodec?: string): string {
  if (ext === 'm4a' || (acodec && acodec.includes('mp4a'))) return 'audio/mp4';
  if (ext === 'webm' || (acodec && acodec.includes('opus'))) return 'audio/webm';
  if (ext === 'ogg') return 'audio/ogg';
  return 'audio/mp4';
}

async function extractWithYtDlp(videoId: string): Promise<ResolvedStream> {
  const ytdlp = await getYtDlp();
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const info = (await ytdlp.getInfoAsync(watchUrl)) as unknown as YtDlpVideoInfo;

  if (info?.is_live) {
    throw new Error('Live streams are not supported for audio-only seeking.');
  }

  const best = pickBestAudioFormat(info?.formats || []);
  if (!best || !best.url) {
    throw new Error('No audio-only format found via yt-dlp.');
  }

  const headers: Record<string, string> = {};
  if (best.http_headers && typeof best.http_headers === 'object') {
    for (const [k, v] of Object.entries(best.http_headers)) {
      if (typeof v !== 'string') continue;
      const lower = k.toLowerCase();
      if (lower === 'accept-encoding' || lower.startsWith('sec-fetch-')) continue;
      headers[k] = v;
    }
  }

  const contentLength =
    typeof best.filesize === 'number'
      ? best.filesize
      : typeof best.filesize_approx === 'number'
        ? best.filesize_approx
        : undefined;

  return {
    id: videoId,
    url: best.url,
    headers,
    mimeType: mimeFromFormat(best.ext, best.acodec),
    contentLength,
    title: info?.title || 'Unknown Track',
    uploader: info?.uploader || info?.channel || 'YouTube Audio',
    duration: typeof info?.duration === 'number' ? Math.round(info.duration) : 0,
    thumbnail: info?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    engine: 'yt-dlp',
    expiresAt: Date.now() + STREAM_TTL_MS,
  };
}

async function extractWithInnertubeFallback(videoId: string): Promise<ResolvedStream> {
  const yt = await getInnertube();
  const clients: Array<'IOS' | 'YTMUSIC' | 'ANDROID'> = ['IOS', 'YTMUSIC', 'ANDROID'];

  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(videoId, { client });
      const fmt = info.chooseFormat({ type: 'audio', quality: 'best' });
      const decipheredUrl = await fmt.decipher(yt.session.player);
      if (!decipheredUrl) continue;

      const mimeType = fmt.mime_type?.split(';')[0] || 'audio/mp4';
      const contentLength = fmt.content_length ? Number(fmt.content_length) : undefined;

      return {
        id: videoId,
        url: decipheredUrl,
        headers:
          client === 'IOS'
            ? {
                'User-Agent':
                  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
              }
            : {},
        mimeType,
        contentLength,
        title: info.basic_info?.title || 'Unknown Track',
        uploader: info.basic_info?.author || 'YouTube Audio',
        duration: info.basic_info?.duration || 0,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        engine: 'youtubei',
        expiresAt: Date.now() + STREAM_TTL_MS,
      };
    } catch {
      // Try next client
    }
  }

  throw new Error('All YouTube audio extraction engines failed for this track.');
}

export function invalidateStreamCache(videoId: string) {
  streamCache.delete(videoId);
}

export async function resolveAudioStream(
  videoId: string,
  forceRefresh = false
): Promise<ResolvedStream> {
  if (!forceRefresh) {
    const cached = streamCache.get(videoId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }
  } else {
    streamCache.delete(videoId);
  }

  const existing = inflightStreams.get(videoId);
  if (existing && !forceRefresh) {
    return existing;
  }

  const job = (async () => {
    try {
      const resolved = await extractWithYtDlp(videoId);
      streamCache.set(videoId, resolved);
      return resolved;
    } catch (ytdlpErr) {
      console.warn(
        '[YouTube] yt-dlp extraction failed, trying InnerTube fallback:',
        ytdlpErr instanceof Error ? ytdlpErr.message : String(ytdlpErr)
      );
      const fallback = await extractWithInnertubeFallback(videoId);
      streamCache.set(videoId, fallback);
      return fallback;
    }
  })().finally(() => {
    inflightStreams.delete(videoId);
  });

  inflightStreams.set(videoId, job);
  return job;
}
