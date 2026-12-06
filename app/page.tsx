'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Search,
  User,
  Radio,
  Loader2,
  Play,
  Plus,
  FolderPlus,
  X,
  Disc3,
  Sparkles,
  ListMusic,
  Pause,
  SkipForward,
  Clock,
} from 'lucide-react';
import AudioPlayer, { type AudioPlayerRef } from '@/components/AudioPlayer';
import LibraryPanel from '@/components/LibraryPanel';
import PlayerDeck from '@/components/PlayerDeck';
import AiCopilot from '@/components/AiCopilot';
import PlaylistModal from '@/components/PlaylistModal';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  formatTime,
  type ChatMessage,
  type Metrics,
  type ProfileId,
  type Track,
} from '@/lib/types';

interface SupabasePlaylistRow {
  name: string;
}

interface SupabasePlaylistTrackRow {
  playlist_name: string;
  track_id: string;
  title: string;
  artist: string;
  thumbnail?: string;
}

interface SupabaseLikedRow {
  track_id: string;
  title: string;
  artist: string;
  stream_url?: string;
  thumbnail?: string;
}

interface SupabaseMetricRow {
  track_id: string;
  play_count?: number;
  total_listen_time?: number;
  last_listened_at?: string;
}

interface SearchVideoItem {
  id: string;
  title: string;
  artist: string;
  duration?: number;
  thumbnail?: string;
}

function defaultWelcomeMessage(profile: ProfileId): ChatMessage[] {
  return [
    {
      sender: 'ai',
      text: `Studio ready for ${profile}. Try "play lofi chill beats", "search linkin park", or paste a YouTube link.`,
    },
  ];
}

export default function Home() {
  const playerRef = useRef<AudioPlayerRef | null>(null);

  // Profile & Mobile Navigation
  const [currentProfile, setCurrentProfile] = useState<ProfileId>('Guest');
  const [mobileTab, setMobileTab] = useState<'player' | 'library' | 'copilot'>('player');

  // Search Bar & Results
  const [searchInput, setSearchInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  // Core Playback State
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [trackProgress, setTrackProgress] = useState({ currentTime: 0, duration: 0 });
  const [isLooping, setIsLooping] = useState(false);
  const [isShuffled, setIsShuffled] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);

  // Collections & Discovery
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState<number>(-1);
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [likedSongs, setLikedSongs] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Record<string, Track[]>>({});
  const [expandedPlaylist, setExpandedPlaylist] = useState<string | null>(null);
  const [activePlaylistModalTrack, setActivePlaylistModalTrack] = useState<Track | null>(null);

  // AI Copilot State
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    defaultWelcomeMessage('Guest')
  );
  const [chatInput, setChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);

  // Toast Notification
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Listening Metrics
  const [profileMetrics, setProfileMetrics] = useState<Record<string, Metrics>>({});
  const lastTimeTickRef = useRef<number>(0);
  const elapsedAccumulatorRef = useRef<number>(0);
  const activeTrackIdRef = useRef<string | null>(null);
  const retriedTrackRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  // Close search dropdown on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSearchDropdown(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Load saved volume once on mount via async microtask (avoids hydration mismatch & sync effect lint)
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const savedVol = localStorage.getItem('audiooo_volume');
      if (savedVol) {
        const parsed = parseFloat(savedVol);
        if (!Number.isNaN(parsed)) {
          setVolume(Math.min(1, Math.max(0, parsed)));
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Load profile collections, chat, and metrics cleanly in async effect
  useEffect(() => {
    let cancelled = false;

    async function loadProfileState(profile: ProfileId) {
      await Promise.resolve();
      if (cancelled) return;

      // 1. Chat history
      const savedChat = localStorage.getItem(`ai_stream_chat_history_${profile}`);
      if (savedChat) {
        try {
          setMessages(JSON.parse(savedChat) as ChatMessage[]);
        } catch {
          setMessages(defaultWelcomeMessage(profile));
        }
      } else {
        setMessages(defaultWelcomeMessage(profile));
      }

      // 2. Playlists
      let loadedPlaylists: Record<string, Track[]> | null = null;
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: listData, error: listError } = await supabase
            .from('playlists')
            .select('*')
            .eq('profile_id', profile);
          const { data: tracksData } = await supabase
            .from('playlist_tracks')
            .select('*')
            .eq('profile_id', profile);
          if (!listError && listData) {
            const mapped: Record<string, Track[]> = {};
            (listData as SupabasePlaylistRow[]).forEach((pl) => {
              mapped[pl.name] = [];
            });
            if (tracksData) {
              (tracksData as SupabasePlaylistTrackRow[]).forEach((t) => {
                if (mapped[t.playlist_name]) {
                  mapped[t.playlist_name].push({
                    id: t.track_id,
                    title: t.title,
                    artist: t.artist,
                    streamUrl: '',
                    thumbnail: t.thumbnail,
                  });
                }
              });
            }
            loadedPlaylists = mapped;
          }
        } catch {
          // LocalStorage fallback
        }
      }
      if (!loadedPlaylists) {
        const saved = localStorage.getItem(`ai_stream_playlists_${profile}`);
        if (saved) {
          try {
            loadedPlaylists = JSON.parse(saved) as Record<string, Track[]>;
          } catch {
            loadedPlaylists = {};
          }
        } else {
          loadedPlaylists = {};
        }
      }
      if (!cancelled) setPlaylists(loadedPlaylists);

      // 3. Liked songs
      let loadedLikes: Track[] | null = null;
      if (isSupabaseConfigured && supabase) {
        try {
          const { data, error } = await supabase
            .from('liked_songs')
            .select('*')
            .eq('profile_id', profile);
          if (!error && data) {
            loadedLikes = (data as SupabaseLikedRow[]).map((item) => ({
              id: item.track_id,
              title: item.title,
              artist: item.artist,
              streamUrl: item.stream_url || '',
              thumbnail: item.thumbnail,
            }));
          }
        } catch {
          // LocalStorage fallback
        }
      }
      if (!loadedLikes) {
        const saved = localStorage.getItem(`ai_stream_liked_${profile}`);
        if (saved) {
          try {
            loadedLikes = JSON.parse(saved) as Track[];
          } catch {
            loadedLikes = [];
          }
        } else {
          loadedLikes = [];
        }
      }
      if (!cancelled) setLikedSongs(loadedLikes);

      // 4. Metrics
      let loadedMetrics: Record<string, Metrics> | null = null;
      if (isSupabaseConfigured && supabase) {
        try {
          const { data, error } = await supabase
            .from('song_metrics')
            .select('*')
            .eq('profile_id', profile);
          if (!error && data) {
            const mapped: Record<string, Metrics> = {};
            (data as SupabaseMetricRow[]).forEach((row) => {
              mapped[row.track_id] = {
                playCount: row.play_count || 0,
                totalTime: row.total_listen_time || 0,
                lastListened: row.last_listened_at || '',
              };
            });
            loadedMetrics = mapped;
          }
        } catch {
          // LocalStorage fallback
        }
      }
      if (!loadedMetrics) {
        const saved = localStorage.getItem(`ai_stream_metrics_${profile}`);
        if (saved) {
          try {
            loadedMetrics = JSON.parse(saved) as Record<string, Metrics>;
          } catch {
            loadedMetrics = {};
          }
        } else {
          loadedMetrics = {};
        }
      }
      if (!cancelled) setProfileMetrics(loadedMetrics);

      lastTimeTickRef.current = 0;
      elapsedAccumulatorRef.current = 0;
      activeTrackIdRef.current = null;
    }

    loadProfileState(currentProfile);
    return () => {
      cancelled = true;
    };
  }, [currentProfile]);

  const saveChatHistory = (next: ChatMessage[]) => {
    setMessages(next);
    localStorage.setItem(`ai_stream_chat_history_${currentProfile}`, JSON.stringify(next));
  };

  const flushMetrics = async (
    trackId: string,
    secondsToAdd: number,
    incrementPlayCount: boolean,
    meta?: { title?: string; artist?: string }
  ) => {
    if (secondsToAdd <= 0 && !incrementPlayCount) return;

    setProfileMetrics((prev) => {
      const current = prev[trackId] || { playCount: 0, totalTime: 0, lastListened: '' };
      const next = {
        ...prev,
        [trackId]: {
          playCount: current.playCount + (incrementPlayCount ? 1 : 0),
          totalTime: current.totalTime + Math.round(secondsToAdd),
          lastListened: new Date().toISOString(),
        },
      };
      localStorage.setItem(`ai_stream_metrics_${currentProfile}`, JSON.stringify(next));
      return next;
    });

    if (isSupabaseConfigured && supabase) {
      try {
        const { data } = await supabase
          .from('song_metrics')
          .select('*')
          .match({ profile_id: currentProfile, track_id: trackId })
          .maybeSingle();

        const existing = data as SupabaseMetricRow | null;
        await supabase.from('song_metrics').upsert({
          profile_id: currentProfile,
          track_id: trackId,
          play_count: (existing?.play_count || 0) + (incrementPlayCount ? 1 : 0),
          total_listen_time:
            (existing?.total_listen_time || 0) + Math.round(secondsToAdd),
          last_listened_at: new Date().toISOString(),
          title: meta?.title || currentTrack?.title || 'Unknown Track',
          artist: meta?.artist || currentTrack?.artist || 'YouTube Audio',
        });
      } catch {
        // Non-fatal
      }
    }
  };

  // Fetch Related Tracks via /api/related (with /api/search fallback)
  const fetchRecommendations = useCallback(async (track: Track) => {
    try {
      const res = await fetch(`/api/related?id=${encodeURIComponent(track.id)}`);
      if (res.ok) {
        const data = (await res.json()) as { videos?: SearchVideoItem[] };
        if (Array.isArray(data?.videos) && data.videos.length > 0) {
          setRecommendations(data.videos.map((v) => ({ ...v, streamUrl: '' })));
          return;
        }
      }
      const searchRes = await fetch(
        `/api/search?q=${encodeURIComponent(`${track.artist} ${track.title}`)}`
      );
      if (searchRes.ok) {
        const data = (await searchRes.json()) as { videos?: SearchVideoItem[] };
        if (Array.isArray(data?.videos)) {
          setRecommendations(
            data.videos
              .filter((v) => v.id !== track.id)
              .slice(0, 8)
              .map((v) => ({ ...v, streamUrl: '' }))
          );
        }
      }
    } catch {
      // Non-fatal
    }
  }, []);

  // Pre-warm next track in queue silently
  useEffect(() => {
    if (currentQueueIndex >= 0 && currentQueueIndex + 1 < queue.length) {
      const nextTrack = queue[currentQueueIndex + 1];
      if (nextTrack?.id) {
        fetch(`/api/stream?id=${encodeURIComponent(nextTrack.id)}`).catch(() => {});
      }
    }
  }, [currentQueueIndex, queue]);

  // Core stream loader
  const loadAndPlayTrack = async (
    trackMeta: Track | string,
    opts?: {
      customQueue?: Track[];
      queueIndex?: number;
      forceRefresh?: boolean;
    }
  ): Promise<Track | null> => {
    const id = typeof trackMeta === 'string' ? trackMeta : trackMeta.id;
    const baseMeta = typeof trackMeta === 'string' ? null : trackMeta;

    setIsLoading(true);
    setPlaybackError(null);

    try {
      const res = await fetch(
        `/api/stream?id=${encodeURIComponent(id)}${opts?.forceRefresh ? '&refresh=1' : ''}`
      );
      const data = (await res.json()) as {
        id?: string;
        streamUrl?: string;
        title?: string;
        uploader?: string;
        duration?: number;
        thumbnail?: string;
        engine?: string;
        details?: string;
        error?: string;
      };
      if (!res.ok || !data?.streamUrl) {
        throw new Error(data?.details || data?.error || 'Failed to resolve audio stream.');
      }

      const resolvedTrack: Track = {
        id: data.id || id,
        title: data.title || baseMeta?.title || 'Unknown Track',
        artist: data.uploader || baseMeta?.artist || 'YouTube Audio',
        streamUrl: opts?.forceRefresh
          ? `${data.streamUrl}&v=${Date.now()}`
          : data.streamUrl,
        thumbnail:
          baseMeta?.thumbnail ||
          data.thumbnail ||
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        duration: data.duration || baseMeta?.duration || 0,
        engine: data.engine,
      };

      // Flush prior track elapsed time and increment play count for new track
      if (activeTrackIdRef.current && activeTrackIdRef.current !== resolvedTrack.id) {
        void flushMetrics(activeTrackIdRef.current, elapsedAccumulatorRef.current, false);
      }
      activeTrackIdRef.current = resolvedTrack.id;
      elapsedAccumulatorRef.current = 0;
      lastTimeTickRef.current = 0;
      if (!opts?.forceRefresh) {
        retriedTrackRef.current = null;
      }

      setCurrentTrack(resolvedTrack);
      setTrackProgress({ currentTime: 0, duration: resolvedTrack.duration || 0 });

      void flushMetrics(resolvedTrack.id, 0, true, {
        title: resolvedTrack.title,
        artist: resolvedTrack.artist,
      });
      void fetchRecommendations(resolvedTrack);

      if (opts?.customQueue) {
        const idx = opts.queueIndex ?? 0;
        const nextQueue = opts.customQueue.map((t, i) => (i === idx ? resolvedTrack : t));
        setQueue(nextQueue);
        setCurrentQueueIndex(idx);
      } else {
        setQueue((prev) => {
          const existingIdx = prev.findIndex((t) => t.id === resolvedTrack.id);
          if (existingIdx >= 0) {
            const copy = [...prev];
            copy[existingIdx] = resolvedTrack;
            setCurrentQueueIndex(existingIdx);
            return copy;
          }
          const appended = [...prev, resolvedTrack];
          setCurrentQueueIndex(appended.length - 1);
          return appended;
        });
      }

      return resolvedTrack;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to stream this track.';
      setPlaybackError(msg);
      showToast(msg);
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const playQueueIndex = async (index: number, activeQueue = queue) => {
    if (index < 0 || index >= activeQueue.length) return;
    setCurrentQueueIndex(index);
    await loadAndPlayTrack(activeQueue[index], {
      customQueue: activeQueue,
      queueIndex: index,
    });
  };

  const handleTrackEnd = () => {
    if (isLooping) {
      playerRef.current?.seek(0);
      playerRef.current?.play();
      return;
    }

    if (queue.length > 0) {
      if (isShuffled && queue.length > 1) {
        let nextIdx = currentQueueIndex;
        while (nextIdx === currentQueueIndex) {
          nextIdx = Math.floor(Math.random() * queue.length);
        }
        void playQueueIndex(nextIdx);
        return;
      }
      if (currentQueueIndex < queue.length - 1) {
        void playQueueIndex(currentQueueIndex + 1);
        return;
      }
    }

    setIsPlaying(false);
    setTrackProgress((p) => ({ ...p, currentTime: 0 }));
  };

  const handlePrevious = () => {
    if (trackProgress.currentTime > 4) {
      playerRef.current?.seek(0);
      return;
    }
    if (queue.length > 0 && currentQueueIndex > 0) {
      void playQueueIndex(currentQueueIndex - 1);
    }
  };

  const handlePlaybackError = async (errMsg: string) => {
    if (currentTrack && retriedTrackRef.current !== currentTrack.id) {
      retriedTrackRef.current = currentTrack.id;
      showToast('Stream interrupted — refreshing audio link...');
      await loadAndPlayTrack(currentTrack, {
        customQueue: queue,
        queueIndex: currentQueueIndex >= 0 ? currentQueueIndex : 0,
        forceRefresh: true,
      });
      return;
    }
    setPlaybackError(errMsg);
  };

  const handleProgressUpdate = (currentTime: number, duration: number) => {
    const finalDuration =
      duration && Number.isFinite(duration) && duration > 0
        ? duration
        : currentTrack?.duration || 0;

    setTrackProgress({ currentTime, duration: finalDuration });

    if (isPlaying && currentTrack) {
      const diff = currentTime - lastTimeTickRef.current;
      if (diff > 0 && diff < 2.5) {
        elapsedAccumulatorRef.current += diff;
      }
      if (elapsedAccumulatorRef.current >= 15) {
        void flushMetrics(currentTrack.id, elapsedAccumulatorRef.current, false);
        elapsedAccumulatorRef.current = 0;
      }
    }
    lastTimeTickRef.current = currentTime;
  };

  const handleToggleShuffle = () => {
    const next = !isShuffled;
    setIsShuffled(next);
    showToast(next ? 'Shuffle enabled' : 'Shuffle disabled');
  };

  const handleQueueTrack = (track: Track) => {
    setQueue((prev) => {
      if (prev.some((t) => t.id === track.id)) {
        showToast(`"${track.title}" is already in queue`);
        return prev;
      }
      showToast(`Queued "${track.title}"`);
      return [...prev, track];
    });
  };

  // Likes
  const handleToggleLike = async (targetTrack = currentTrack) => {
    if (!targetTrack) return;
    const isAlreadyLiked = likedSongs.some((s) => s.id === targetTrack.id);

    let updated: Track[];
    if (isAlreadyLiked) {
      updated = likedSongs.filter((s) => s.id !== targetTrack.id);
      if (isSupabaseConfigured && supabase) {
        try {
          await supabase
            .from('liked_songs')
            .delete()
            .match({ profile_id: currentProfile, track_id: targetTrack.id });
        } catch {}
      }
      showToast(`Removed "${targetTrack.title}" from favorites`);
    } else {
      const entry: Track = {
        id: targetTrack.id,
        title: targetTrack.title,
        artist: targetTrack.artist,
        streamUrl: targetTrack.streamUrl || '',
        thumbnail:
          targetTrack.thumbnail || `https://i.ytimg.com/vi/${targetTrack.id}/hqdefault.jpg`,
      };
      updated = [entry, ...likedSongs];
      if (isSupabaseConfigured && supabase) {
        try {
          await supabase.from('liked_songs').upsert({
            profile_id: currentProfile,
            track_id: entry.id,
            title: entry.title,
            artist: entry.artist,
            stream_url: entry.streamUrl,
            thumbnail: entry.thumbnail,
          });
        } catch {}
      }
      showToast(`Saved "${targetTrack.title}" to favorites`);
    }

    setLikedSongs(updated);
    localStorage.setItem(`ai_stream_liked_${currentProfile}`, JSON.stringify(updated));
  };

  // Playlists
  const createNewPlaylist = async (name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    if (playlists[trimmed]) {
      showToast(`Playlist "${trimmed}" already exists`);
      return false;
    }
    const next = { ...playlists, [trimmed]: [] };
    setPlaylists(next);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(next));
    showToast(`Created playlist "${trimmed}"`);

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('playlists')
          .upsert({ profile_id: currentProfile, name: trimmed });
      } catch {}
    }
    return true;
  };

  const addTrackToPlaylist = async (playlistName: string, track: Track) => {
    const existing = playlists[playlistName] || [];
    if (existing.some((t) => t.id === track.id)) {
      showToast(`Already in "${playlistName}"`);
      setActivePlaylistModalTrack(null);
      return;
    }

    const updatedTracks = [...existing, track];
    const next = { ...playlists, [playlistName]: updatedTracks };
    setPlaylists(next);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(next));
    setActivePlaylistModalTrack(null);
    showToast(`Added "${track.title}" to "${playlistName}"`);

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('playlists')
          .upsert({ profile_id: currentProfile, name: playlistName });
        await supabase.from('playlist_tracks').upsert({
          profile_id: currentProfile,
          playlist_name: playlistName,
          track_id: track.id,
          title: track.title,
          artist: track.artist,
          thumbnail:
            track.thumbnail || `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`,
        });
      } catch {}
    }
  };

  const removeTrackFromPlaylist = async (playlistName: string, trackId: string) => {
    const existing = playlists[playlistName] || [];
    const next = {
      ...playlists,
      [playlistName]: existing.filter((t) => t.id !== trackId),
    };
    setPlaylists(next);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(next));

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('playlist_tracks')
          .delete()
          .match({
            profile_id: currentProfile,
            playlist_name: playlistName,
            track_id: trackId,
          });
      } catch {}
    }
  };

  const deletePlaylist = async (playlistName: string) => {
    const next = { ...playlists };
    delete next[playlistName];
    setPlaylists(next);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(next));
    if (expandedPlaylist === playlistName) setExpandedPlaylist(null);
    showToast(`Deleted playlist "${playlistName}"`);

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('playlist_tracks')
          .delete()
          .match({ profile_id: currentProfile, playlist_name: playlistName });
        await supabase
          .from('playlists')
          .delete()
          .match({ profile_id: currentProfile, name: playlistName });
      } catch {}
    }
  };

  // URL / Playlist Resolver
  const handleUrlResolve = async (rawUrl: string): Promise<string | null> => {
    let videoId = rawUrl.trim();
    let playlistId = '';
    let urlIndex = 0;

    try {
      const parsed = new URL(rawUrl.trim());
      playlistId = parsed.searchParams.get('list') || '';
      const idx = parsed.searchParams.get('index');
      urlIndex = idx ? Math.max(0, parseInt(idx, 10) - 1) : 0;

      if (parsed.hostname === 'youtu.be') {
        videoId = parsed.pathname.slice(1).split('/')[0];
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
    } catch {}

    if (playlistId) {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/playlist?list=${encodeURIComponent(playlistId)}`);
        const data = (await res.json()) as {
          playlistName?: string;
          tracks?: SearchVideoItem[];
          details?: string;
        };
        if (!res.ok || !Array.isArray(data?.tracks) || data.tracks.length === 0) {
          throw new Error(data?.details || 'Playlist unavailable');
        }
        const tracks: Track[] = data.tracks.map((t) => ({ ...t, streamUrl: '' }));
        const startIdx = urlIndex < tracks.length ? urlIndex : 0;
        setQueue(tracks);
        await loadAndPlayTrack(tracks[startIdx], {
          customQueue: tracks,
          queueIndex: startIdx,
        });
        return `Loaded playlist "${data.playlistName || 'YouTube Playlist'}" (${tracks.length} tracks).`;
      } catch (err: unknown) {
        if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
          const track = await loadAndPlayTrack(videoId);
          return track ? `Playlist fallback: playing "${track.title}".` : null;
        }
        showToast(err instanceof Error ? err.message : 'Failed to load playlist');
        return null;
      } finally {
        setIsLoading(false);
      }
    }

    if (videoId) {
      const track = await loadAndPlayTrack(videoId);
      return track ? `Now playing "${track.title}".` : null;
    }
    return null;
  };

  // Header Search Bar Submit
  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;

    if (
      q.includes('youtube.com/') ||
      q.includes('youtu.be/') ||
      q.includes('list=') ||
      /^[a-zA-Z0-9_-]{11}$/.test(q)
    ) {
      setShowSearchDropdown(false);
      await handleUrlResolve(q);
      return;
    }

    setIsSearching(true);
    setShowSearchDropdown(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as {
        videos?: SearchVideoItem[];
        details?: string;
      };
      if (!res.ok) throw new Error(data?.details || 'Search failed');
      setSearchResults((data.videos || []).map((v) => ({ ...v, streamUrl: '' })));
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Search failed');
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // AI Command Router
  const handleSendChat = async (e?: React.FormEvent, customMsg?: string) => {
    if (e) e.preventDefault();
    const rawMsg = customMsg ?? chatInput;
    const userMsg = rawMsg.trim();
    if (!userMsg || isChatLoading) return;

    if (!customMsg) setChatInput('');

    const isUrl =
      userMsg.includes('youtube.com/') ||
      userMsg.includes('youtu.be/') ||
      userMsg.includes('list=');
    if (isUrl) {
      const nextMsgs: ChatMessage[] = [
        ...messages,
        { sender: 'user', text: userMsg },
        { sender: 'ai', text: 'Resolving YouTube stream...' },
      ];
      saveChatHistory(nextMsgs);
      const summary = await handleUrlResolve(userMsg);
      if (summary) {
        saveChatHistory([...nextMsgs, { sender: 'ai', text: summary }]);
      }
      return;
    }

    const withUser: ChatMessage[] = [...messages, { sender: 'user', text: userMsg }];
    saveChatHistory(withUser);
    setIsChatLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg }),
      });
      if (!res.ok) throw new Error('Chat router failed');
      const data = (await res.json()) as {
        action: string;
        query?: string;
        loopState?: boolean;
        playlistName?: string;
        reply?: string;
      };
      const baseHistory: ChatMessage[] = [
        ...withUser,
        { sender: 'ai', text: data.reply || 'Done.' },
      ];
      saveChatHistory(baseHistory);

      if (data.action === 'play' && data.query) {
        const searchRes = await fetch(`/api/search?q=${encodeURIComponent(data.query)}`);
        const searchData = (await searchRes.json()) as { videos?: SearchVideoItem[] };
        const top = searchData?.videos?.[0];
        if (!top) {
          saveChatHistory([
            ...baseHistory,
            { sender: 'ai', text: `No YouTube results found for "${data.query}".` },
          ]);
          return;
        }
        const played = await loadAndPlayTrack({ ...top, streamUrl: '' });
        if (played) {
          saveChatHistory([
            ...baseHistory,
            { sender: 'ai', text: `Now playing "${played.title}" (${played.artist}).` },
          ]);
        }
      } else if (data.action === 'search' && data.query) {
        setSearchInput(data.query);
        setIsSearching(true);
        setShowSearchDropdown(true);
        const searchRes = await fetch(`/api/search?q=${encodeURIComponent(data.query)}`);
        const searchData = (await searchRes.json()) as { videos?: SearchVideoItem[] };
        setSearchResults(
          (searchData?.videos || []).map((v) => ({ ...v, streamUrl: '' }))
        );
        setIsSearching(false);
      } else if (data.action === 'queue' && data.query) {
        const searchRes = await fetch(`/api/search?q=${encodeURIComponent(data.query)}`);
        const searchData = (await searchRes.json()) as { videos?: SearchVideoItem[] };
        const top = searchData?.videos?.[0];
        if (top) {
          const track: Track = { ...top, streamUrl: '' };
          handleQueueTrack(track);
          saveChatHistory([
            ...baseHistory,
            { sender: 'ai', text: `Queued "${track.title}" by ${track.artist}.` },
          ]);
        }
      } else if (data.action === 'pause') {
        playerRef.current?.pause();
      } else if (data.action === 'resume') {
        playerRef.current?.play();
      } else if (data.action === 'next') {
        handleTrackEnd();
      } else if (data.action === 'previous') {
        handlePrevious();
      } else if (data.action === 'shuffle') {
        handleToggleShuffle();
      } else if (data.action === 'like') {
        await handleToggleLike(currentTrack);
      } else if (data.action === 'loop') {
        const nextLoop = typeof data.loopState === 'boolean' ? data.loopState : !isLooping;
        setIsLooping(nextLoop);
        showToast(nextLoop ? 'Repeat enabled' : 'Repeat disabled');
      } else if (data.action === 'clear_queue') {
        setQueue([]);
        setCurrentQueueIndex(-1);
        showToast('Queue cleared');
      } else if (data.action === 'create_playlist' && data.playlistName) {
        await createNewPlaylist(data.playlistName);
        setExpandedPlaylist(data.playlistName);
      } else if (data.action === 'add_to_playlist' && data.playlistName) {
        const targetPlaylist = data.playlistName;
        if (data.query === 'this') {
          if (currentTrack) {
            await addTrackToPlaylist(targetPlaylist, currentTrack);
          } else {
            saveChatHistory([
              ...baseHistory,
              { sender: 'ai', text: 'No track is currently playing.' },
            ]);
          }
        } else if (data.query) {
          const searchRes = await fetch(`/api/search?q=${encodeURIComponent(data.query)}`);
          const searchData = (await searchRes.json()) as { videos?: SearchVideoItem[] };
          const top = searchData?.videos?.[0];
          if (top) {
            await addTrackToPlaylist(targetPlaylist, { ...top, streamUrl: '' });
            setExpandedPlaylist(targetPlaylist);
          }
        }
      } else if (data.action === 'play_playlist' && data.playlistName) {
        const requestedName = data.playlistName.toLowerCase();
        const key = Object.keys(playlists).find(
          (k) => k.toLowerCase() === requestedName
        );
        const tracks = key ? playlists[key] : undefined;
        if (tracks && tracks.length > 0) {
          setQueue(tracks);
          await loadAndPlayTrack(tracks[0], { customQueue: tracks, queueIndex: 0 });
        } else {
          saveChatHistory([
            ...baseHistory,
            {
              sender: 'ai',
              text: `Playlist "${data.playlistName}" is empty or not found.`,
            },
          ]);
        }
      }
    } catch (err: unknown) {
      saveChatHistory([
        ...withUser,
        {
          sender: 'ai',
          text: `Command error: ${err instanceof Error ? err.message : 'Try again.'}`,
        },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleQuickAction = (
    action: 'pause' | 'resume' | 'next' | 'loop' | 'shuffle' | 'clear_queue'
  ) => {
    if (action === 'pause') playerRef.current?.pause();
    else if (action === 'resume') playerRef.current?.play();
    else if (action === 'next') handleTrackEnd();
    else if (action === 'loop') {
      const next = !isLooping;
      setIsLooping(next);
      showToast(next ? 'Repeat enabled' : 'Repeat disabled');
    } else if (action === 'shuffle') handleToggleShuffle();
    else if (action === 'clear_queue') {
      setQueue([]);
      setCurrentQueueIndex(-1);
      showToast('Queue cleared');
    }
  };

  const totalProfileSeconds = Object.values(profileMetrics).reduce(
    (acc, m) => acc + (m.totalTime || 0),
    0
  );
  const totalProfilePlays = Object.values(profileMetrics).reduce(
    (acc, m) => acc + (m.playCount || 0),
    0
  );

  return (
    <div className="min-h-screen bg-[#07080b] text-zinc-100 relative overflow-x-hidden flex flex-col">
      {/* Adaptive Ambient Stage Glow */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-[520px] h-[520px] rounded-full bg-emerald-500/8 blur-[140px]" />
        <div className="absolute -bottom-40 right-1/4 w-[520px] h-[520px] rounded-full bg-cyan-500/8 blur-[140px]" />
        {currentTrack && (
          <div
            style={{
              backgroundImage: `url(${
                currentTrack.thumbnail ||
                `https://i.ytimg.com/vi/${currentTrack.id}/hqdefault.jpg`
              })`,
            }}
            className="absolute inset-0 bg-cover bg-center blur-[160px] opacity-15 scale-110 transition-all duration-1000"
          />
        )}
      </div>

      {/* Main Studio Shell */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col gap-5 flex-1">
        {/* Top Studio Bar */}
        <header className="bg-[#0d1017]/95 border border-white/10 shadow-2xl rounded-3xl px-4 sm:px-6 py-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 relative z-40">
          {/* Brand */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-zinc-950 shadow-lg shadow-emerald-500/20">
                <Radio className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold tracking-tight text-white">
                    Audiooo
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                    Audio-Only
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Direct YouTube Audio Engine • Zero Quota Limits
                </p>
              </div>
            </div>

            {/* Mobile Profile Pill */}
            <div className="flex md:hidden items-center gap-1.5 px-2.5 py-1.5 rounded-xl studio-surface">
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <select
                value={currentProfile}
                onChange={(e) => setCurrentProfile(e.target.value as ProfileId)}
                className="bg-transparent text-xs font-semibold text-zinc-200 outline-none cursor-pointer"
              >
                <option value="Guest" className="bg-zinc-900">
                  Guest
                </option>
                <option value="Profile A" className="bg-zinc-900">
                  Profile A
                </option>
                <option value="Profile B" className="bg-zinc-900">
                  Profile B
                </option>
              </select>
            </div>
          </div>

          {/* Unified Search & YouTube URL Bar */}
          <div ref={searchBoxRef} className="relative flex-1 max-w-xl">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-black/50 border border-white/10 focus-within:border-emerald-400/50 transition-colors"
            >
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onFocus={() => {
                  if (searchResults.length > 0) setShowSearchDropdown(true);
                }}
                placeholder="Search songs, artists, or paste YouTube URL / Mix..."
                className="flex-1 min-w-0 bg-transparent py-1.5 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearchResults([]);
                    setShowSearchDropdown(false);
                  }}
                  className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={isSearching || !searchInput.trim()}
                className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-emerald-500 hover:text-zinc-950 disabled:opacity-40 text-xs font-semibold text-white transition-all cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {isSearching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <span>Search</span>
                )}
              </button>
            </form>

            {/* Interactive Search Results Dropdown */}
            {showSearchDropdown && (
              <div
                style={{ backgroundColor: '#0d1017' }}
                className="absolute left-0 right-0 top-full mt-2 bg-[#0d1017] border border-white/15 rounded-2xl p-3 shadow-[0_24px_60px_rgba(0,0,0,0.96)] z-50 max-h-96 overflow-y-auto"
              >
                <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-white/10">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {isSearching
                      ? 'Searching YouTube...'
                      : `Results (${searchResults.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSearchDropdown(false)}
                    className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <span>Close</span>
                    <X className="w-3 h-3" />
                  </button>
                </div>

                {isSearching ? (
                  <div className="flex items-center justify-center py-8 gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    <span>Fetching tracks directly from YouTube...</span>
                  </div>
                ) : searchResults.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-6">
                    No matching tracks found.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {searchResults.map((track) => (
                      <div
                        key={track.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-white/[0.06] transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowSearchDropdown(false);
                            void loadAndPlayTrack(track);
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <img
                            src={
                              track.thumbnail ||
                              `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`
                            }
                            alt=""
                            className="w-10 h-10 rounded-xl object-cover bg-zinc-900 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-zinc-100 group-hover:text-emerald-300 truncate">
                              {track.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {track.artist}
                              {track.duration ? ` • ${formatTime(track.duration)}` : ''}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setShowSearchDropdown(false);
                              void loadAndPlayTrack(track);
                            }}
                            className="p-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-zinc-950 transition-all cursor-pointer"
                            title="Play now"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQueueTrack(track)}
                            className="p-2 rounded-lg studio-surface hover:bg-white/15 text-zinc-300 transition-colors cursor-pointer"
                            title="Add to queue"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setActivePlaylistModalTrack(track)}
                            className="p-2 rounded-lg studio-surface hover:bg-white/15 text-zinc-300 transition-colors cursor-pointer"
                            title="Save to playlist"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Desktop Profile & Listening Stats */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl studio-surface text-[11px] text-zinc-400 font-mono">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                Studio: {totalProfilePlays} plays • {formatTime(totalProfileSeconds)}
              </span>
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl studio-surface">
              <User className="w-4 h-4 text-emerald-400" />
              <select
                value={currentProfile}
                onChange={(e) => setCurrentProfile(e.target.value as ProfileId)}
                className="bg-transparent text-xs font-semibold text-zinc-200 outline-none cursor-pointer pr-1"
              >
                <option value="Guest" className="bg-zinc-900 text-zinc-100">
                  Guest Studio
                </option>
                <option value="Profile A" className="bg-zinc-900 text-zinc-100">
                  Profile A
                </option>
                <option value="Profile B" className="bg-zinc-900 text-zinc-100">
                  Profile B
                </option>
              </select>
            </div>
          </div>
        </header>

        {/* Mobile Segmented Navigation */}
        <div className="flex lg:hidden items-center gap-1.5 p-1 rounded-2xl studio-panel">
          <button
            type="button"
            onClick={() => setMobileTab('player')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              mobileTab === 'player'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Disc3 className="w-3.5 h-3.5" />
            <span>Player</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('library')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              mobileTab === 'library'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Library</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('copilot')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              mobileTab === 'copilot'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Copilot</span>
          </button>
        </div>

        {/* 3-Column Studio Grid */}
        <main className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start flex-1">
          {/* Left: Library & Playlists */}
          <div
            className={`lg:col-span-3 ${
              mobileTab === 'library' ? 'block' : 'hidden lg:block'
            }`}
          >
            <LibraryPanel
              likedSongs={likedSongs}
              playlists={playlists}
              currentTrackId={currentTrack?.id}
              isPlaying={isPlaying}
              expandedPlaylist={expandedPlaylist}
              setExpandedPlaylist={setExpandedPlaylist}
              onPlayTrack={(track, listContext, idx) => {
                if (listContext) {
                  void loadAndPlayTrack(track, {
                    customQueue: listContext,
                    queueIndex: idx ?? 0,
                  });
                } else {
                  void loadAndPlayTrack(track);
                }
              }}
              onQueueTrack={handleQueueTrack}
              onCreatePlaylist={createNewPlaylist}
              onDeletePlaylist={deletePlaylist}
              onRemoveTrackFromPlaylist={removeTrackFromPlaylist}
              onOpenPlaylistModal={(track) => setActivePlaylistModalTrack(track)}
              onUnlikeTrack={(track) => {
                void handleToggleLike(track);
              }}
            />
          </div>

          {/* Center: Hero Player Deck & Queue/Similar */}
          <div
            className={`lg:col-span-5 ${
              mobileTab === 'player' ? 'block' : 'hidden lg:block'
            }`}
          >
            <PlayerDeck
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              isLoading={isLoading}
              isBuffering={isBuffering}
              playbackError={playbackError}
              progress={trackProgress}
              isLooping={isLooping}
              isShuffled={isShuffled}
              volume={volume}
              isMuted={isMuted}
              isLiked={
                currentTrack ? likedSongs.some((s) => s.id === currentTrack.id) : false
              }
              trackMetrics={currentTrack ? profileMetrics[currentTrack.id] : undefined}
              queue={queue}
              currentQueueIndex={currentQueueIndex}
              recommendations={recommendations}
              onPlayPause={() => {
                if (!currentTrack) return;
                if (isPlaying) playerRef.current?.pause();
                else playerRef.current?.play();
              }}
              onNext={handleTrackEnd}
              onPrevious={handlePrevious}
              onToggleLoop={() => {
                const next = !isLooping;
                setIsLooping(next);
                showToast(next ? 'Repeat enabled' : 'Repeat disabled');
              }}
              onToggleShuffle={handleToggleShuffle}
              onSeek={(time) => {
                playerRef.current?.seek(time);
                setTrackProgress((p) => ({ ...p, currentTime: time }));
                lastTimeTickRef.current = time;
              }}
              onVolumeChange={(v) => {
                setVolume(v);
                setIsMuted(false);
                localStorage.setItem('audiooo_volume', String(v));
              }}
              onToggleMute={() => setIsMuted((m) => !m)}
              onToggleLike={() => {
                void handleToggleLike(currentTrack);
              }}
              onOpenPlaylistModal={(track) => setActivePlaylistModalTrack(track)}
              onRetryTrack={() => {
                if (currentTrack) {
                  void loadAndPlayTrack(currentTrack, {
                    customQueue: queue,
                    queueIndex: currentQueueIndex >= 0 ? currentQueueIndex : 0,
                    forceRefresh: true,
                  });
                }
              }}
              onPlayQueueIndex={(idx) => {
                void playQueueIndex(idx);
              }}
              onRemoveFromQueue={(idx) => {
                const nextQueue = queue.filter((_, qIdx) => qIdx !== idx);
                setQueue(nextQueue);
                if (idx === currentQueueIndex) {
                  setCurrentQueueIndex(-1);
                  setCurrentTrack(null);
                  setIsPlaying(false);
                } else if (idx < currentQueueIndex) {
                  setCurrentQueueIndex(currentQueueIndex - 1);
                }
              }}
              onClearQueue={() => {
                setQueue([]);
                setCurrentQueueIndex(-1);
                showToast('Queue cleared');
              }}
              onPlayRecommended={(track) => {
                void loadAndPlayTrack(track);
              }}
              onQueueTrack={handleQueueTrack}
            />
          </div>

          {/* Right: AI Command Copilot */}
          <div
            className={`lg:col-span-4 ${
              mobileTab === 'copilot' ? 'block' : 'hidden lg:block'
            }`}
          >
            <AiCopilot
              messages={messages}
              chatInput={chatInput}
              setChatInput={setChatInput}
              isChatLoading={isChatLoading}
              onSendChat={handleSendChat}
              onClearChat={() =>
                saveChatHistory([
                  { sender: 'ai', text: 'Conversation cleared. Ready for your next command.' },
                ])
              }
              onQuickAction={handleQuickAction}
            />
          </div>
        </main>

        {/* Persistent Mobile Mini-Player Bar when viewing Library or AI Copilot */}
        {currentTrack && mobileTab !== 'player' && (
          <div className="lg:hidden sticky bottom-3 z-40 studio-panel rounded-2xl p-3 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMobileTab('player')}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <img
                src={
                  currentTrack.thumbnail ||
                  `https://i.ytimg.com/vi/${currentTrack.id}/hqdefault.jpg`
                }
                alt=""
                className="w-10 h-10 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {currentTrack.title}
                </p>
                <p className="text-[10px] text-zinc-400 truncate">{currentTrack.artist}</p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (isPlaying) playerRef.current?.pause();
                  else playerRef.current?.play();
                }}
                className="p-2.5 rounded-xl bg-white text-zinc-950 cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={handleTrackEnd}
                disabled={queue.length === 0 || currentQueueIndex >= queue.length - 1}
                className="p-2.5 rounded-xl studio-surface text-zinc-200 disabled:opacity-30 cursor-pointer"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Preserved Native AudioPlayer Component */}
      <AudioPlayer
        ref={playerRef}
        currentTrack={currentTrack}
        setIsPlaying={setIsPlaying}
        onTrackEnd={handleTrackEnd}
        onProgressUpdate={handleProgressUpdate}
        loop={isLooping}
        volume={volume}
        muted={isMuted}
        onBufferingChange={setIsBuffering}
        onPlaybackError={handlePlaybackError}
        onNext={handleTrackEnd}
        onPrevious={handlePrevious}
      />

      {/* Save-to-Playlist Modal */}
      <PlaylistModal
        track={activePlaylistModalTrack}
        playlists={playlists}
        onClose={() => setActivePlaylistModalTrack(null)}
        onAddTrack={addTrackToPlaylist}
        onCreateAndAdd={async (name, track) => {
          const ok = await createNewPlaylist(name);
          if (ok || playlists[name]) {
            await addTrackToPlaylist(name, track);
          }
        }}
      />

      {/* Non-blocking Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl studio-panel border-emerald-500/30 text-xs font-medium text-emerald-200 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
