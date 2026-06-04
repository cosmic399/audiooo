'use client';

import { useState, useRef, useEffect } from 'react';
import { 
  Play, Pause, Music, Search, Loader2, Send, Trash2, Terminal, 
  Heart, Repeat, ListMusic, User, ArrowRight, SkipForward, X, RefreshCw, BarChart2, Plus, FolderPlus
} from 'lucide-react';
import AudioPlayer from '../components/AudioPlayer';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface Track {
  id: string;
  title: string;
  artist: string;
  streamUrl: string;
  thumbnail?: string;
  duration?: number;
}

interface Metrics {
  playCount: number;
  totalTime: number; // in seconds
  lastListened: string;
}

export default function Home() {
  const playerRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Profile Selector
  const [currentProfile, setCurrentProfile] = useState<'Guest' | 'Profile A' | 'Profile B'>('Guest');

  // Core Media Player States
  const [videoIdInput, setVideoIdInput] = useState('dQw4w9WgXcQ');
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [trackProgress, setTrackProgress] = useState({ currentTime: 0, duration: 0 });
  const [uploader, setUploader] = useState('');

  // Queue and Playback States
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState<number>(-1);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [likedSongs, setLikedSongs] = useState<Track[]>([]);

  // Playlists States (Record mapping Playlist Name -> Array of Tracks)
  const [playlists, setPlaylists] = useState<Record<string, Track[]>>({});
  const [expandedPlaylist, setExpandedPlaylist] = useState<string | null>(null);

  // Modal / Overlay Dialogs
  const [activePlaylistModalTrack, setActivePlaylistModalTrack] = useState<Track | null>(null);
  const [newPlaylistNameInput, setNewPlaylistNameInput] = useState('');

  // Sliding UI Page State inside Player Card: 'player' | 'lists'
  const [playerPage, setPlayerPage] = useState<'player' | 'lists'>('player');

  // AI Intent Chat States
  const [messages, setMessages] = useState<Array<{ sender: 'user' | 'ai', text: string }>>([
    { sender: 'ai', text: "Console online. I am your Gemini-powered assistant. Try typing: \"play lofi chill hip hop\", \"loop current track\", or paste a YouTube Mix link." }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);

  // Active panel views inside lists page: 'queue' | 'recommendations' | 'liked' | 'playlists'
  const [activePanel, setActivePanel] = useState<'queue' | 'recommendations' | 'liked' | 'playlists'>('recommendations');

  // Metrics Accumulators
  const lastTimeTickRef = useRef<number>(0);
  const elapsedAccumulatorRef = useRef<number>(0);
  const activeTrackIdRef = useRef<string | null>(null);
  const [profileMetrics, setProfileMetrics] = useState<Record<string, Metrics>>({});

  // Dynamic particle configuration stored to prevent SSR mismatch
  const [particles, setParticles] = useState<Array<{ left: number, size: number, delay: number, duration: number }>>([]);

  // Setup random background particles once on mount
  useEffect(() => {
    const list = [...Array(15)].map(() => ({
      left: Math.random() * 100,
      size: 8 + Math.random() * 18,
      delay: Math.random() * 20,
      duration: 18 + Math.random() * 15
    }));
    setParticles(list);
  }, []);

  // Load chat history and metrics from localStorage/Supabase on mount
  useEffect(() => {
    const savedChat = localStorage.getItem(`ai_stream_chat_history_${currentProfile}`);
    if (savedChat) {
      try {
        setMessages(JSON.parse(savedChat));
      } catch (e) {}
    } else {
      setMessages([
        { sender: 'ai', text: `Console online for profile: ${currentProfile}. Ask me to \"play [song]\" or \"loop\" to get started!` }
      ]);
    }
    
    // Load liked songs, playlists, & metrics
    fetchLikedSongs(currentProfile);
    fetchPlaylists(currentProfile);
    fetchMetrics(currentProfile);

    // Reset ticks on profile change
    lastTimeTickRef.current = 0;
    elapsedAccumulatorRef.current = 0;
    activeTrackIdRef.current = null;
  }, [currentProfile]);

  // Scroll to bottom when messages list updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load playlists from Supabase or localStorage
  const fetchPlaylists = async (profile: string) => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: listData, error: listError } = await (supabase as any)
          .from('playlists')
          .select('*')
          .eq('profile_id', profile);

        const { data: tracksData, error: tracksError } = await (supabase as any)
          .from('playlist_tracks')
          .select('*')
          .eq('profile_id', profile);

        if (listError) throw listError;
        if (listData) {
          const mapped: Record<string, Track[]> = {};
          listData.forEach((pl: any) => {
            mapped[pl.name] = [];
          });
          if (tracksData) {
            tracksData.forEach((track: any) => {
              if (mapped[track.playlist_name]) {
                mapped[track.playlist_name].push({
                  id: track.track_id,
                  title: track.title,
                  artist: track.artist,
                  streamUrl: '',
                  thumbnail: track.thumbnail
                });
              }
            });
          }
          setPlaylists(mapped);
          return;
        }
      } catch (err: any) {
        console.warn("Supabase playlists fetch failed, using local storage fallback:", err.message);
      }
    }

    const saved = localStorage.getItem(`ai_stream_playlists_${profile}`);
    if (saved) {
      try {
        setPlaylists(JSON.parse(saved));
      } catch (_) {
        setPlaylists({});
      }
    } else {
      setPlaylists({});
    }
  };

  // Create new empty playlist
  const createNewPlaylist = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (playlists[trimmed]) {
      alert(`Playlist "${trimmed}" already exists!`);
      return;
    }

    const nextPlaylists = { ...playlists, [trimmed]: [] };
    setPlaylists(nextPlaylists);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(nextPlaylists));

    if (isSupabaseConfigured && supabase) {
      try {
        await (supabase as any)
          .from('playlists')
          .upsert({ profile_id: currentProfile, name: trimmed });
      } catch (err: any) {
        console.warn("Supabase playlist creation failed:", err.message);
      }
    }
  };

  // Add track to custom playlist
  const addTrackToPlaylist = async (playlistName: string, track: Track) => {
    const currentTracks = playlists[playlistName] || [];
    if (currentTracks.some(t => t.id === track.id)) {
      alert(`Song is already in "${playlistName}"!`);
      setActivePlaylistModalTrack(null);
      return;
    }

    const updatedTracks = [...currentTracks, track];
    const nextPlaylists = { ...playlists, [playlistName]: updatedTracks };
    setPlaylists(nextPlaylists);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(nextPlaylists));
    setActivePlaylistModalTrack(null);

    // Sync to Supabase
    if (isSupabaseConfigured && supabase) {
      try {
        await (supabase as any)
          .from('playlists')
          .upsert({ profile_id: currentProfile, name: playlistName });

        await (supabase as any)
          .from('playlist_tracks')
          .upsert({
            profile_id: currentProfile,
            playlist_name: playlistName,
            track_id: track.id,
            title: track.title,
            artist: track.artist,
            thumbnail: track.thumbnail || `https://img.youtube.com/vi/${track.id}/hqdefault.jpg`
          });
      } catch (err: any) {
        console.warn("Supabase playlist track append failed:", err.message);
      }
    }
  };

  // Remove track from playlist
  const removeTrackFromPlaylist = async (playlistName: string, trackId: string) => {
    const currentTracks = playlists[playlistName] || [];
    const updatedTracks = currentTracks.filter(t => t.id !== trackId);
    const nextPlaylists = { ...playlists, [playlistName]: updatedTracks };
    setPlaylists(nextPlaylists);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(nextPlaylists));

    if (isSupabaseConfigured && supabase) {
      try {
        await (supabase as any)
          .from('playlist_tracks')
          .delete()
          .match({ profile_id: currentProfile, playlist_name: playlistName, track_id: trackId });
      } catch (err: any) {
        console.warn("Supabase playlist track delete failed:", err.message);
      }
    }
  };

  // Delete entire playlist
  const deletePlaylist = async (playlistName: string) => {
    if (!confirm(`Are you sure you want to delete the playlist "${playlistName}"?`)) return;

    const nextPlaylists = { ...playlists };
    delete nextPlaylists[playlistName];
    setPlaylists(nextPlaylists);
    localStorage.setItem(`ai_stream_playlists_${currentProfile}`, JSON.stringify(nextPlaylists));
    if (expandedPlaylist === playlistName) setExpandedPlaylist(null);

    if (isSupabaseConfigured && supabase) {
      try {
        await (supabase as any)
          .from('playlist_tracks')
          .delete()
          .match({ profile_id: currentProfile, playlist_name: playlistName });

        await (supabase as any)
          .from('playlists')
          .delete()
          .match({ profile_id: currentProfile, name: playlistName });
      } catch (err: any) {
        console.warn("Supabase playlist deletion failed:", err.message);
      }
    }
  };

  // Load metrics
  const fetchMetrics = async (profile: string) => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await (supabase as any)
          .from('song_metrics')
          .select('*')
          .eq('profile_id', profile);
        if (error) throw error;
        if (data) {
          const mapped: Record<string, Metrics> = {};
          data.forEach((row: any) => {
            mapped[row.track_id] = {
              playCount: row.play_count || 0,
              totalTime: row.total_listen_time || 0,
              lastListened: row.last_listened_at || ''
            };
          });
          setProfileMetrics(mapped);
          return;
        }
      } catch (err: any) {
        console.warn("Supabase song_metrics fetch failed, using local storage fallback:", err.message);
      }
    }

    const savedMetrics = localStorage.getItem(`ai_stream_metrics_${profile}`);
    if (savedMetrics) {
      try {
        setProfileMetrics(JSON.parse(savedMetrics));
      } catch (_) {
        setProfileMetrics({});
      }
    } else {
      setProfileMetrics({});
    }
  };

  // Sync listening metrics to database/local storage efficiently (low overhead)
  const flushMetrics = async (trackId: string, secondsToAdd: number, incrementPlayCount: boolean) => {
    if (secondsToAdd <= 0 && !incrementPlayCount) return;

    setProfileMetrics(prev => {
      const current = prev[trackId] || { playCount: 0, totalTime: 0, lastListened: '' };
      const updated = {
        playCount: current.playCount + (incrementPlayCount ? 1 : 0),
        totalTime: current.totalTime + Math.round(secondsToAdd),
        lastListened: new Date().toISOString()
      };
      
      const nextMetrics = { ...prev, [trackId]: updated };
      localStorage.setItem(`ai_stream_metrics_${currentProfile}`, JSON.stringify(nextMetrics));
      return nextMetrics;
    });

    if (isSupabaseConfigured && supabase) {
      try {
        const { data } = await (supabase as any)
          .from('song_metrics')
          .select('*')
          .match({ profile_id: currentProfile, track_id: trackId })
          .maybeSingle();

        const currentPlayCount = (data?.play_count || 0) + (incrementPlayCount ? 1 : 0);
        const currentTotalTime = (data?.total_listen_time || 0) + Math.round(secondsToAdd);

        await (supabase as any)
          .from('song_metrics')
          .upsert({
            profile_id: currentProfile,
            track_id: trackId,
            play_count: currentPlayCount,
            total_listen_time: currentTotalTime,
            last_listened_at: new Date().toISOString(),
            title: currentTrack?.title || 'Unknown Track',
            artist: currentTrack?.artist || 'Unknown Artist'
          });
      } catch (err: any) {
        console.warn("Supabase song_metrics update skipped:", err.message);
      }
    }
  };

  // Fetch Liked Songs with Supabase sync and local fallback
  const fetchLikedSongs = async (profile: string) => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await (supabase as any)
          .from('liked_songs')
          .select('*')
          .eq('profile_id', profile);
        
        if (error) throw error;
        if (data) {
          setLikedSongs(data.map((item: any) => ({
            id: item.track_id,
            title: item.title,
            artist: item.artist,
            streamUrl: item.stream_url || '',
            thumbnail: item.thumbnail
          })));
          return;
        }
      } catch (err: any) {
        console.warn("Supabase liked_songs fetch failed (using local storage fallback):", err.message);
      }
    }
    
    // LocalStorage Fallback
    const saved = localStorage.getItem(`ai_stream_liked_${profile}`);
    if (saved) {
      try {
        setLikedSongs(JSON.parse(saved));
      } catch (_) {}
    } else {
      setLikedSongs([]);
    }
  };

  // Toggle Like Song
  const handleToggleLike = async () => {
    if (!currentTrack) return;
    
    const isAlreadyLiked = likedSongs.some(s => s.id === currentTrack.id);
    let updatedLikes: Track[] = [];

    if (isAlreadyLiked) {
      updatedLikes = likedSongs.filter(s => s.id !== currentTrack.id);
      
      // Attempt Supabase delete
      if (isSupabaseConfigured && supabase) {
        try {
          const { error } = await (supabase as any)
            .from('liked_songs')
            .delete()
            .match({ profile_id: currentProfile, track_id: currentTrack.id });
          if (error) throw error;
        } catch (err: any) {
          console.warn("Supabase like delete failed:", err.message);
        }
      }
    } else {
      const newLike: Track = {
        id: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artist,
        streamUrl: currentTrack.streamUrl,
        thumbnail: currentTrack.thumbnail || `https://img.youtube.com/vi/${currentTrack.id}/hqdefault.jpg`
      };
      updatedLikes = [...likedSongs, newLike];

      // Attempt Supabase insert
      if (isSupabaseConfigured && supabase) {
        try {
          const { error } = await (supabase as any)
            .from('liked_songs')
            .upsert({
              profile_id: currentProfile,
              track_id: currentTrack.id,
              title: currentTrack.title,
              artist: currentTrack.artist,
              stream_url: currentTrack.streamUrl,
              thumbnail: currentTrack.thumbnail || `https://img.youtube.com/vi/${currentTrack.id}/hqdefault.jpg`
            });
          if (error) throw error;
        } catch (err: any) {
          console.warn("Supabase like insert failed:", err.message);
        }
      }
    }

    setLikedSongs(updatedLikes);
    localStorage.setItem(`ai_stream_liked_${currentProfile}`, JSON.stringify(updatedLikes));
  };

  // Fetch Recommended Tracks
  const fetchRecommendations = async (track: Track) => {
    try {
      const query = `${track.artist} ${track.title}`;
      const searchRes = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      if (searchRes.ok) {
        const data = await searchRes.json();
        if (data && data.videos) {
          const filtered = data.videos
            .filter((v: any) => v.id !== track.id)
            .map((v: any) => ({
              id: v.id,
              title: v.title,
              artist: v.artist,
              streamUrl: '',
              thumbnail: `https://img.youtube.com/vi/${v.id}/hqdefault.jpg`,
              duration: v.duration || 0
            }));
          setRecommendations(filtered.slice(0, 6));
        }
      }
    } catch (e) {
      console.warn("Failed to retrieve recommendations:", e);
    }
  };

  // Triggered when a track finishes loading
  useEffect(() => {
    if (currentTrack) {
      fetchRecommendations(currentTrack);
      
      if (activeTrackIdRef.current && activeTrackIdRef.current !== currentTrack.id) {
        flushMetrics(activeTrackIdRef.current, elapsedAccumulatorRef.current, false);
      }
      activeTrackIdRef.current = currentTrack.id;
      elapsedAccumulatorRef.current = 0;
      lastTimeTickRef.current = 0;
      
      flushMetrics(currentTrack.id, 0, true);
    }
  }, [currentTrack?.id]);

  // Clean up metrics accumulator on unmount or profile switch
  useEffect(() => {
    return () => {
      if (activeTrackIdRef.current && elapsedAccumulatorRef.current > 0) {
        flushMetrics(activeTrackIdRef.current, elapsedAccumulatorRef.current, false);
      }
    };
  }, [currentProfile]);

  // Helper to update and persist chat history
  const saveChatHistory = (newMessages: Array<{ sender: 'user' | 'ai', text: string }>) => {
    setMessages(newMessages);
    localStorage.setItem(`ai_stream_chat_history_${currentProfile}`, JSON.stringify(newMessages));
  };

  const handleClearChat = () => {
    saveChatHistory([
      { sender: 'ai', text: "Chat console history cleared. How can I assist you next?" }
    ]);
  };

  // Parse pastes to extract playlist ID and stream ID
  const handleUrlPasteOrSubmit = async (val: string) => {
    let videoId = val.trim();
    let playlistId = '';
    let urlIndex = 0;

    try {
      if (val.includes('youtube.com') || val.includes('youtu.be')) {
        const urlObj = new URL(val);
        const searchParams = urlObj.searchParams;
        
        playlistId = searchParams.get('list') || '';
        
        const indexVal = searchParams.get('index');
        urlIndex = indexVal ? parseInt(indexVal, 10) - 1 : 0;

        if (urlObj.hostname === 'youtu.be') {
          videoId = urlObj.pathname.slice(1);
        } else {
          videoId = searchParams.get('v') || '';
        }
      }
    } catch (_) {}

    if (playlistId) {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/playlist?list=${playlistId}`);
        if (!res.ok) throw new Error('Playlist load failed');
        const data = await res.json();
        
        if (data.tracks && data.tracks.length > 0) {
          setQueue(data.tracks);
          setPlayerPage('lists');
          setActivePanel('queue');
          
          const startIdx = urlIndex >= 0 && urlIndex < data.tracks.length ? urlIndex : 0;
          playTrackFromQueue(startIdx, data.tracks);
          
          saveChatHistory([
            ...messages,
            { sender: 'ai', text: `Loaded playlist "${data.playlistName}" (${data.tracks.length} tracks). Starting playback.` }
          ]);
        }
      } catch (err: any) {
        console.error(err);
        alert('Failed to fetch playlist contents. Falling back to single video.');
        if (videoId) loadSingleTrack(videoId);
      } finally {
        setIsLoading(false);
      }
    } else if (videoId) {
      loadSingleTrack(videoId);
    }
  };

  // Helper to load and stream a single video ID
  const loadSingleTrack = async (id: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/stream?id=${id}`);
      if (!res.ok) throw new Error('Failed to resolve stream');
      const data = await res.json();
      
      if (!data.streamUrl) throw new Error('No streamUrl returned from API');
      
      const nextTrack: Track = {
        id: id,
        title: data.title || 'Unknown Track',
        artist: data.uploader || 'YouTube Stream',
        streamUrl: data.streamUrl,
        thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
        duration: data.duration || 0
      };

      setUploader(data.uploader || 'YouTube Stream');
      setVideoIdInput(id);
      setCurrentTrack(nextTrack);
      setTrackProgress({ currentTime: 0, duration: 0 });

      if (!queue.some(s => s.id === id)) {
        const updatedQueue = [...queue, nextTrack];
        setQueue(updatedQueue);
        setCurrentQueueIndex(updatedQueue.length - 1);
      } else {
        const idx = queue.findIndex(s => s.id === id);
        setCurrentQueueIndex(idx);
      }

    } catch (err) {
      console.error(err);
      alert('Error fetching stream. Please verify the Video ID.');
    } finally {
      setIsLoading(false);
    }
  };

  // Play from a specific index in the queue
  const playTrackFromQueue = async (index: number, activeQueue = queue) => {
    if (index < 0 || index >= activeQueue.length) return;
    setCurrentQueueIndex(index);
    const track = activeQueue[index];

    setIsLoading(true);
    try {
      const res = await fetch(`/api/stream?id=${track.id}`);
      if (!res.ok) throw new Error('Failed to resolve stream');
      const data = await res.json();
      
      setUploader(data.uploader || track.artist || 'YouTube Stream');
      setVideoIdInput(track.id);
      setCurrentTrack({
        id: track.id,
        title: data.title || track.title,
        artist: data.uploader || track.artist,
        streamUrl: data.streamUrl,
        thumbnail: track.thumbnail || `https://img.youtube.com/vi/${track.id}/hqdefault.jpg`,
        duration: track.duration || data.duration || 0
      });
      setTrackProgress({ currentTime: 0, duration: 0 });
    } catch (err) {
      console.error("Queue playback error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Auto-advance or Loop when song finishes
  const handleTrackEnd = () => {
    if (isLooping) {
      playerRef.current?.seek(0);
      playerRef.current?.play();
      return;
    }

    if (queue.length > 0 && currentQueueIndex < queue.length - 1) {
      playTrackFromQueue(currentQueueIndex + 1);
    } else {
      setIsPlaying(false);
      setTrackProgress({ currentTime: 0, duration: 0 });
    }
  };

  // Progress ticks accumulate listen time efficiently
  const handleProgressUpdate = (currentTime: number, duration: number) => {
    const fallbackDuration = currentTrack?.duration || 0;
    const finalDuration = (duration && isFinite(duration) && duration > 0) 
      ? duration 
      : fallbackDuration;

    setTrackProgress({ currentTime, duration: finalDuration });

    if (isPlaying && currentTrack) {
      const diff = currentTime - lastTimeTickRef.current;
      if (diff > 0 && diff < 2.5) {
        elapsedAccumulatorRef.current += diff;
      }
      
      if (elapsedAccumulatorRef.current >= 15) {
        flushMetrics(currentTrack.id, elapsedAccumulatorRef.current, false);
        elapsedAccumulatorRef.current = 0;
      }
    }
    lastTimeTickRef.current = currentTime;
  };

  const handlePlayPause = () => {
    if (!currentTrack) return;
    if (isPlaying) {
      playerRef.current?.pause();
    } else {
      playerRef.current?.play();
    }
  };

  const handleProgressBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentTrack) return;
    const fallbackDuration = currentTrack.duration || 0;
    const finalDuration = (trackProgress.duration && isFinite(trackProgress.duration) && trackProgress.duration > 0)
      ? trackProgress.duration
      : fallbackDuration;

    if (finalDuration === 0) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    const seekTime = (clickX / width) * finalDuration;
    
    playerRef.current?.seek(seekTime);
    setTrackProgress(prev => ({ ...prev, currentTime: seekTime }));
    lastTimeTickRef.current = seekTime;
  };

  const formatTime = (time: number) => {
    if (isNaN(time) || !isFinite(time)) return '--:--';
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // AI Command Router Submit
  const handleSendChat = async (e?: React.FormEvent, customMsg?: string) => {
    if (e) e.preventDefault();
    const rawMsg = customMsg || chatInput;
    if (!rawMsg.trim() || isChatLoading) return;

    const userMsg = rawMsg.trim();
    if (!customMsg) setChatInput('');

    // If the input is a YouTube URL or playlist param, route it directly to URL paste handler
    const isUrl = userMsg.includes('youtube.com/') || userMsg.includes('youtu.be/') || userMsg.includes('list=');
    if (isUrl) {
      saveChatHistory([
        ...messages,
        { sender: 'user' as const, text: userMsg },
        { sender: 'ai' as const, text: 'Resolving YouTube stream link...' }
      ]);
      handleUrlPasteOrSubmit(userMsg);
      return;
    }
    
    const updatedMessages = [...messages, { sender: 'user' as const, text: userMsg }];
    saveChatHistory(updatedMessages);
    setIsChatLoading(true);

    try {
      const chatRes = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg })
      });

      if (!chatRes.ok) throw new Error('Chat routing error');
      const chatData = await chatRes.json();

      const nextMessages = [...updatedMessages, { sender: 'ai' as const, text: chatData.reply }];
      saveChatHistory(nextMessages);

      // 1. Play command
      if (chatData.action === 'play' && chatData.query) {
        const messagesWithSearch = [...nextMessages, { sender: 'ai' as const, text: `Searching database for "${chatData.query}"...` }];
        setMessages(messagesWithSearch);

        try {
          const searchRes = await fetch(`/api/search?q=${encodeURIComponent(chatData.query)}`);
          if (!searchRes.ok) throw new Error('Search failed');
          const searchData = await searchRes.json();

          if (!searchData.videos || searchData.videos.length === 0) {
            saveChatHistory([...nextMessages, { sender: 'ai' as const, text: `No results found for "${chatData.query}"` }]);
            return;
          }

          const topVideo = searchData.videos[0];
          
          setIsLoading(true);
          const streamRes = await fetch(`/api/stream?id=${topVideo.id}`);
          if (!streamRes.ok) throw new Error('Stream failed');
          const streamData = await streamRes.json();

          const targetTrack: Track = {
            id: topVideo.id,
            title: streamData.title || topVideo.title,
            artist: streamData.uploader || topVideo.artist || 'YouTube Stream',
            streamUrl: streamData.streamUrl,
            thumbnail: `https://img.youtube.com/vi/${topVideo.id}/hqdefault.jpg`,
            duration: topVideo.duration || 0
          };

          setUploader(streamData.uploader || topVideo.artist || 'YouTube Stream');
          setVideoIdInput(topVideo.id);
          setCurrentTrack(targetTrack);
          setTrackProgress({ currentTime: 0, duration: 0 });

          const updatedQueue = [...queue, targetTrack];
          setQueue(updatedQueue);
          setCurrentQueueIndex(updatedQueue.length - 1);

          saveChatHistory([
            ...nextMessages,
            { sender: 'ai' as const, text: `Now playing: "${targetTrack.title}" (${targetTrack.artist})` }
          ]);
        } catch (searchErr: any) {
          console.error(searchErr);
          saveChatHistory([
            ...nextMessages,
            { sender: 'ai' as const, text: `Error streaming track: ${searchErr.message}` }
          ]);
        } finally {
          setIsLoading(false);
        }
      }

      // 2. Queue command
      else if (chatData.action === 'queue' && chatData.query) {
        try {
          const searchRes = await fetch(`/api/search?q=${encodeURIComponent(chatData.query)}`);
          const searchData = await searchRes.json();
          if (searchData.videos && searchData.videos.length > 0) {
            const topVideo = searchData.videos[0];
            const targetTrack: Track = {
              id: topVideo.id,
              title: topVideo.title,
              artist: topVideo.artist,
              streamUrl: '',
              thumbnail: `https://img.youtube.com/vi/${topVideo.id}/hqdefault.jpg`,
              duration: topVideo.duration || 0
            };
            setQueue([...queue, targetTrack]);
            saveChatHistory([
              ...nextMessages,
              { sender: 'ai' as const, text: `Added to queue: "${targetTrack.title}" by ${targetTrack.artist}.` }
            ]);
            setPlayerPage('lists');
            setActivePanel('queue');
          }
        } catch (e) {
          console.error(e);
        }
      }

      // 3. Loop command
      else if (chatData.action === 'loop') {
        const loopVal = typeof chatData.loopState === 'boolean' ? chatData.loopState : !isLooping;
        setIsLooping(loopVal);
        saveChatHistory([
          ...nextMessages,
          { sender: 'ai' as const, text: `Looping is now ${loopVal ? 'activated' : 'deactivated'} for the current song.` }
        ]);
      }

      // 4. Clear queue command
      else if (chatData.action === 'clear_queue') {
        setQueue([]);
        setCurrentQueueIndex(-1);
      }

      // 5. Next / Skip command
      else if (chatData.action === 'next') {
        handleTrackEnd();
      }

      // 6. Pause command
      else if (chatData.action === 'pause') {
        playerRef.current?.pause();
      }

      // 7. Resume command
      else if (chatData.action === 'resume') {
        playerRef.current?.play();
      }

      // 8. Create Playlist command (AI)
      else if (chatData.action === 'create_playlist' && chatData.playlistName) {
        await createNewPlaylist(chatData.playlistName);
        setPlayerPage('lists');
        setActivePanel('playlists');
        setExpandedPlaylist(chatData.playlistName);
      }

      // 9. Add to Playlist command (AI)
      else if (chatData.action === 'add_to_playlist' && chatData.playlistName) {
        const playlistName = chatData.playlistName;
        if (chatData.query === 'this') {
          if (currentTrack) {
            await addTrackToPlaylist(playlistName, currentTrack);
          } else {
            saveChatHistory([...nextMessages, { sender: 'ai' as const, text: "No song is currently playing to add." }]);
          }
        } else if (chatData.query) {
          const searchRes = await fetch(`/api/search?q=${encodeURIComponent(chatData.query)}`);
          const searchData = await searchRes.json();
          if (searchData.videos && searchData.videos.length > 0) {
            const topVideo = searchData.videos[0];
            const targetTrack: Track = {
              id: topVideo.id,
              title: topVideo.title,
              artist: topVideo.artist,
              streamUrl: '',
              thumbnail: `https://img.youtube.com/vi/${topVideo.id}/hqdefault.jpg`,
              duration: topVideo.duration || 0
            };
            await addTrackToPlaylist(playlistName, targetTrack);
            saveChatHistory([
              ...nextMessages,
              { sender: 'ai' as const, text: `Successfully added "${targetTrack.title}" to your "${playlistName}" playlist.` }
            ]);
            setPlayerPage('lists');
            setActivePanel('playlists');
            setExpandedPlaylist(playlistName);
          }
        }
      }

      // 10. Play Playlist command (AI)
      else if (chatData.action === 'play_playlist' && chatData.playlistName) {
        const playlistName = chatData.playlistName;
        const tracks = playlists[playlistName];
        if (tracks && tracks.length > 0) {
          setQueue(tracks);
          setPlayerPage('lists');
          setActivePanel('queue');
          playTrackFromQueue(0, tracks);
        } else {
          saveChatHistory([
            ...nextMessages,
            { sender: 'ai' as const, text: `The playlist "${playlistName}" is empty or does not exist.` }
          ]);
        }
      }

    } catch (err: any) {
      console.error(err);
      saveChatHistory([
        ...updatedMessages,
        { sender: 'ai' as const, text: `System link failure. Please try again. [${err.message || 'Error'}]` }
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const currentTrackDuration = currentTrack 
    ? ((trackProgress.duration && isFinite(trackProgress.duration) && trackProgress.duration > 0) ? trackProgress.duration : (currentTrack.duration || 0)) 
    : 0;

  const progressPercent = currentTrackDuration > 0
    ? (trackProgress.currentTime / currentTrackDuration) * 100
    : 0;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0a0b0d] text-zinc-100 font-sans p-4 sm:p-6 relative overflow-hidden selection:bg-zinc-700 selection:text-zinc-200">
      
      {/* 1. Ambient floating stars field that drifts faster when playing */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        {particles.map((p, i) => (
          <div 
            key={i}
            className="ambient-particle"
            style={{
              left: `${p.left}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration / (isPlaying ? 2.5 : 1)}s`,
              opacity: isPlaying ? 0.45 : 0.25
            }}
          />
        ))}
      </div>

      {/* Blurred Cover Art Ambient Background Glow */}
      {currentTrack && (
        <div 
          style={{ backgroundImage: `url(${currentTrack.thumbnail || `https://img.youtube.com/vi/${currentTrack.id}/hqdefault.jpg`})` }}
          className="absolute inset-0 bg-cover bg-center blur-[120px] opacity-15 pointer-events-none transition-all duration-1000 scale-110"
        />
      )}

      {/* Glowing Orbs */}
      <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-zinc-650/5 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-96 h-96 bg-slate-650/5 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-md md:max-w-5xl z-10 flex flex-col gap-5">
        
        {/* Top Header Row with Profile Switcher */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-zinc-900 pb-4">
          <div className="flex flex-col sm:items-start text-center sm:text-left gap-1">
            <h1 className="text-3xl font-black tracking-wider metallic-gradient-text select-none">
              AI STREAM PLAYER
            </h1>
            <p className="text-xs text-zinc-500 font-semibold uppercase tracking-widest">Zone 4 Memory Console Engine</p>
          </div>
          
          <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-900/40 border border-zinc-800/80 rounded-2xl backdrop-blur-xl">
            <User className="w-4 h-4 text-zinc-400" />
            <select 
              value={currentProfile}
              onChange={(e) => setCurrentProfile(e.target.value as any)}
              className="bg-transparent border-none text-xs font-semibold outline-none text-zinc-300 cursor-pointer pr-4"
            >
              <option value="Guest" className="bg-zinc-900 text-zinc-100">Guest Console</option>
              <option value="Profile A" className="bg-zinc-900 text-zinc-100">Profile A</option>
              <option value="Profile B" className="bg-zinc-900 text-zinc-100">Profile B</option>
            </select>
          </div>
        </div>

        {/* Split Grid for Player and Chat Console */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          
          {/* Left Column: Player Console with sliding page carousel & metallic glowing shadows */}
          <div className={`flex flex-col p-6 metallic-card rounded-3xl transition-all duration-500 min-h-[460px] overflow-hidden relative ${isPlaying ? 'playing-card-glow' : ''}`}>
            
            {/* Sliding Pages Wrapper */}
            <div 
              style={{ transform: `translateX(${playerPage === 'player' ? '0%' : '-50%'})` }}
              className="flex w-[200%] flex-1 transition-transform duration-500 ease-out"
            >
              
              {/* PAGE 1: Native Spinning Vinyl Player view */}
              <div className="w-1/2 flex-shrink-0 flex flex-col justify-between px-3 py-4 relative rounded-2xl overflow-hidden min-h-[380px]">
                
                {/* Track cover art as crisp card background */}
                {currentTrack && (
                  <div 
                    style={{ backgroundImage: `url(${currentTrack.thumbnail || `https://img.youtube.com/vi/${currentTrack.id}/hqdefault.jpg`})` }}
                    className="absolute inset-0 bg-cover bg-center opacity-30 z-0 scale-105"
                  />
                )}
                {/* Dark gradient overlay to ensure metallic text contrast */}
                <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-transparent z-0 rounded-2xl" />

                <div className="z-10 flex flex-col justify-between flex-1 gap-6">

                {/* CarPlay style Auto-Rolling Title / Marquee */}
                <div className="flex items-center justify-between gap-4 mt-2 px-1 relative w-full overflow-hidden">
                  <div className="flex flex-col min-w-0 flex-1 overflow-hidden">
                    <div className="w-full overflow-hidden relative" style={{ maskImage: 'linear-gradient(to right, transparent, white 8%, white 92%, transparent)' }}>
                      <h2 className={`text-lg font-bold tracking-tight text-zinc-100 ${currentTrack && currentTrack.title.length > 25 ? 'animate-marquee' : 'truncate'}`}>
                        {currentTrack ? currentTrack.title : 'No Track Loaded'}
                      </h2>
                    </div>
                    <p className="text-xs font-semibold text-slate-400 tracking-wide uppercase truncate mt-0.5">
                      {currentTrack ? uploader : 'Paste a link or prompt AI'}
                    </p>
                  </div>
                  
                  {/* Heart & Playlist control buttons */}
                  {currentTrack && (
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button 
                        onClick={() => setActivePlaylistModalTrack(currentTrack)}
                        className="p-2 rounded-xl hover:bg-zinc-800/40 text-zinc-500 hover:text-zinc-200 transition-colors"
                        title="Add to custom playlist"
                      >
                        <FolderPlus className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={handleToggleLike}
                        className="p-2 rounded-xl hover:bg-zinc-800/40 text-zinc-500 hover:text-zinc-200 transition-colors"
                        title="Add to Favorites"
                      >
                        <Heart 
                          className={`w-5 h-5 transition-transform active:scale-90 ${
                            likedSongs.some(s => s.id === currentTrack.id) 
                              ? 'fill-zinc-300 text-zinc-300 scale-105 filter drop-shadow-[0_0_8px_rgba(148,163,184,0.25)]' 
                              : 'text-zinc-500'
                          }`} 
                        />
                      </button>
                    </div>
                  )}
                </div>

                {/* Progress bar slider */}
                <div className="flex flex-col gap-1.5 mt-4">
                  <div 
                    onClick={handleProgressBarClick}
                    className="w-full h-2 bg-zinc-800/80 rounded-full overflow-hidden relative cursor-pointer group"
                  >
                    <div 
                      style={{ width: `${progressPercent}%` }}
                      className={`h-full bg-gradient-to-r from-zinc-300 to-slate-400 rounded-full transition-all duration-100 relative ${isPlaying ? 'animate-progress-vibe' : ''}`}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-zinc-500 font-semibold select-none">
                    <span>{formatTime(trackProgress.currentTime)}</span>
                    <span className="flex items-center gap-1">
                      {currentTrack && profileMetrics[currentTrack.id] && (
                        <span className="text-[9px] text-zinc-655 font-medium flex items-center gap-0.5 mr-2">
                          <BarChart2 className="w-2.5 h-2.5" />
                          <span>{profileMetrics[currentTrack.id].playCount} plays ({formatTime(profileMetrics[currentTrack.id].totalTime)})</span>
                        </span>
                      )}
                      <span>{formatTime(currentTrackDuration)}</span>
                    </span>
                  </div>
                </div>

                {/* Control buttons */}
                <div className="flex items-center justify-center mt-3 gap-5">
                  <button 
                    onClick={() => setIsLooping(!isLooping)}
                    className={`p-2.5 rounded-xl transition-all duration-200 ${isLooping ? 'bg-zinc-850 text-zinc-250 border border-zinc-700/60' : 'text-zinc-500 hover:text-zinc-300'}`}
                    title="Toggle Loop"
                  >
                    <Repeat className="w-4 h-4" />
                  </button>

                  <button 
                    onClick={handlePlayPause}
                    disabled={!currentTrack}
                    className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 disabled:bg-zinc-850 disabled:text-zinc-750 shadow-xl ${isPlaying ? 'bg-zinc-100 text-zinc-950 hover:bg-zinc-200' : 'metallic-btn text-white hover:scale-105 active:scale-95'}`}
                  >
                    {isPlaying ? <Pause className="w-6 h-6 fill-current animate-pulse" /> : <Play className="w-6 h-6 fill-current translate-x-0.5" />}
                  </button>

                  <button 
                    onClick={handleTrackEnd}
                    disabled={queue.length === 0 || currentQueueIndex >= queue.length - 1}
                    className="p-2.5 rounded-xl text-zinc-500 hover:text-zinc-300 disabled:text-zinc-800 transition-colors"
                    title="Skip"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div> {/* Close z-10 content container */}
            </div>   {/* Close Page 1 card container */}

              {/* PAGE 2: Sliding lists (Active Queue, Recommendations, Favorites, Playlists) */}
              <div className="w-1/2 flex-shrink-0 flex flex-col justify-between px-1 h-full">
                
                {/* Tab Navigation header */}
                <div className="flex border-b border-zinc-850 gap-3.5 mb-3 overflow-x-auto select-none no-scrollbar">
                  <button 
                    onClick={() => setActivePanel('recommendations')}
                    className={`pb-2 text-[10px] font-bold tracking-wider uppercase border-b-2 transition-all flex-shrink-0 ${activePanel === 'recommendations' ? 'border-zinc-400 text-zinc-205 font-extrabold' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
                  >
                    Similar
                  </button>
                  <button 
                    onClick={() => setActivePanel('queue')}
                    className={`pb-2 text-[10px] font-bold tracking-wider uppercase border-b-2 transition-all flex items-center gap-1 flex-shrink-0 ${activePanel === 'queue' ? 'border-zinc-400 text-zinc-205 font-extrabold' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
                  >
                    <ListMusic className="w-3.5 h-3.5" />
                    <span>Queue ({queue.length})</span>
                  </button>
                  <button 
                    onClick={() => setActivePanel('liked')}
                    className={`pb-2 text-[10px] font-bold tracking-wider uppercase border-b-2 transition-all flex items-center gap-1 flex-shrink-0 ${activePanel === 'liked' ? 'border-zinc-400 text-zinc-205 font-extrabold' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>Favorites ({likedSongs.length})</span>
                  </button>
                  <button 
                    onClick={() => setActivePanel('playlists')}
                    className={`pb-2 text-[10px] font-bold tracking-wider uppercase border-b-2 transition-all flex-shrink-0 ${activePanel === 'playlists' ? 'border-zinc-400 text-zinc-205 font-extrabold' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
                  >
                    Playlists
                  </button>
                </div>

                {/* Lists list */}
                <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-855 scrollbar-track-transparent pr-1 min-h-[280px] max-h-[300px]">
                  
                  {/* Panel 1: Recommendations */}
                  {activePanel === 'recommendations' && (
                    <div className="flex flex-col gap-2.5">
                      {recommendations.length > 0 ? (
                        recommendations.map((track) => (
                          <div 
                            key={track.id} 
                            className="flex items-center justify-between p-2 hover:bg-zinc-800/25 rounded-xl group transition-all"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <img 
                                src={track.thumbnail || `https://img.youtube.com/vi/${track.id}/hqdefault.jpg`} 
                                alt="Cover" 
                                className="w-10 h-10 rounded-lg object-cover bg-zinc-950 border border-zinc-800 flex-shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-zinc-200 truncate group-hover:text-zinc-350 transition-colors">{track.title}</p>
                                <p className="text-[10px] text-zinc-550 truncate">{track.artist}</p>
                              </div>
                            </div>
                            <div className="flex gap-1.5 ml-2 flex-shrink-0">
                              <button 
                                onClick={() => setActivePlaylistModalTrack(track)}
                                className="p-1.5 hover:bg-zinc-850 border border-zinc-850 rounded-lg text-zinc-500 hover:text-zinc-200"
                                title="Add to playlist"
                              >
                                <FolderPlus className="w-3.5 h-3.5" />
                              </button>
                              <button 
                                onClick={() => {
                                  if (!queue.some(s => s.id === track.id)) {
                                    const updatedQueue = [...queue, track];
                                    setQueue(updatedQueue);
                                    playTrackFromQueue(updatedQueue.length - 1, updatedQueue);
                                  } else {
                                    const idx = queue.findIndex(s => s.id === track.id);
                                    playTrackFromQueue(idx);
                                  }
                                }}
                                className="p-1.5 metallic-btn rounded-lg text-zinc-300 hover:text-white transition-all"
                              >
                                <Play className="w-3 h-3 fill-current" />
                              </button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-[11px] text-zinc-500 text-center py-16">No similar recommendations available yet.</p>
                      )}
                    </div>
                  )}

                  {/* Panel 2: Queue */}
                  {activePanel === 'queue' && (
                    <div className="flex flex-col gap-2.5">
                      {queue.length > 0 ? (
                        queue.map((track, idx) => (
                          <div 
                            key={`${track.id}-${idx}`} 
                            className={`flex items-center justify-between p-2 rounded-xl group transition-all ${idx === currentQueueIndex ? 'bg-zinc-800/35 border border-zinc-700/30' : 'hover:bg-zinc-800/25'}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {/* 5. Miniature Dancing EQ indicator if playing active queue track */}
                              {idx === currentQueueIndex && isPlaying ? (
                                <div className="flex items-end gap-0.5 h-3.5 w-4 flex-shrink-0 justify-center mr-0.5">
                                  <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.1s', animationDuration: '0.5s' }} />
                                  <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.3s', animationDuration: '0.4s' }} />
                                  <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.2s', animationDuration: '0.6s' }} />
                                </div>
                              ) : (
                                <div className="text-[9px] font-bold text-zinc-500 w-4 text-right flex-shrink-0">{idx + 1}</div>
                              )}
                              <img 
                                src={track.thumbnail || `https://img.youtube.com/vi/${track.id}/hqdefault.jpg`} 
                                alt="Cover" 
                                className="w-10 h-10 rounded-lg object-cover bg-zinc-950 border border-zinc-800 flex-shrink-0"
                              />
                              <div className="min-w-0">
                                <p className={`text-xs font-bold truncate ${idx === currentQueueIndex ? 'text-zinc-200' : 'text-zinc-300'}`}>{track.title}</p>
                                <p className="text-[10px] text-zinc-550 truncate">{track.artist}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 ml-2 flex-shrink-0">
                              <button 
                                onClick={() => setActivePlaylistModalTrack(track)}
                                className="p-1.5 hover:bg-zinc-850 border border-zinc-850 rounded-lg text-zinc-500"
                                title="Add to playlist"
                              >
                                <FolderPlus className="w-3.5 h-3.5" />
                              </button>
                              {idx !== currentQueueIndex && (
                                <button 
                                  onClick={() => playTrackFromQueue(idx)}
                                  className="p-1.5 bg-zinc-950/40 hover:bg-zinc-800 border border-zinc-850 rounded-lg text-zinc-400 transition-all"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                </button>
                              )}
                              <button 
                                onClick={() => {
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
                                className="p-1.5 hover:bg-red-950/30 text-zinc-655 hover:text-red-400 rounded-lg transition-all"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-[11px] text-zinc-500 text-center py-16">Play queue is currently empty.</p>
                      )}
                    </div>
                  )}

                  {/* Panel 3: Favorites */}
                  {activePanel === 'liked' && (
                    <div className="flex flex-col gap-2.5">
                      {likedSongs.length > 0 ? (
                        likedSongs.map((track) => (
                          <div 
                            key={track.id} 
                            className="flex items-center justify-between p-2 hover:bg-zinc-800/25 rounded-xl group transition-all"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {currentTrack && currentTrack.id === track.id && isPlaying ? (
                                <div className="flex items-end gap-0.5 h-3.5 w-4 flex-shrink-0 justify-center mr-0.5">
                                  <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.1s', animationDuration: '0.5s' }} />
                                  <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.3s', animationDuration: '0.4s' }} />
                                  <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.2s', animationDuration: '0.6s' }} />
                                </div>
                              ) : null}
                              <img 
                                src={track.thumbnail || `https://img.youtube.com/vi/${track.id}/hqdefault.jpg`} 
                                alt="Cover" 
                                className="w-10 h-10 rounded-lg object-cover bg-zinc-950 border border-zinc-800 flex-shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-zinc-200 truncate group-hover:text-zinc-300 transition-colors">{track.title}</p>
                                <p className="text-[10px] text-zinc-550 truncate">{track.artist}</p>
                              </div>
                            </div>
                            <div className="flex gap-1.5 ml-2 flex-shrink-0">
                              <button 
                                onClick={() => setActivePlaylistModalTrack(track)}
                                className="p-1.5 hover:bg-zinc-850 border border-zinc-850 rounded-lg text-zinc-500 hover:text-zinc-200"
                                title="Add to playlist"
                              >
                                <FolderPlus className="w-3.5 h-3.5" />
                              </button>
                              <button 
                                onClick={() => {
                                  if (!queue.some(s => s.id === track.id)) {
                                    const updatedQueue = [...queue, track];
                                    setQueue(updatedQueue);
                                    playTrackFromQueue(updatedQueue.length - 1, updatedQueue);
                                  } else {
                                    const idx = queue.findIndex(s => s.id === track.id);
                                    playTrackFromQueue(idx);
                                  }
                                }}
                                className="p-1.5 metallic-btn rounded-lg text-zinc-300 hover:text-white transition-all"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                              </button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-[11px] text-zinc-500 text-center py-16">No favorited tracks saved for this profile yet.</p>
                      )}
                    </div>
                  )}

                  {/* Panel 4: Custom User Playlists */}
                  {activePanel === 'playlists' && (
                    <div className="flex flex-col gap-3.5">
                      
                      {/* Create playlist quick bar */}
                      <div className="flex gap-2">
                        <input 
                          type="text" 
                          placeholder="New Playlist Name..."
                          id="playlist-input-field"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const val = e.currentTarget.value.trim();
                              if (val) {
                                createNewPlaylist(val);
                                e.currentTarget.value = '';
                              }
                            }
                          }}
                          className="flex-1 bg-zinc-950/60 border border-zinc-850 px-3 py-1.5 rounded-xl text-xs outline-none focus:border-zinc-500/50"
                        />
                        <button 
                          onClick={() => {
                            const el = document.getElementById('playlist-input-field') as HTMLInputElement;
                            if (el && el.value.trim()) {
                              createNewPlaylist(el.value.trim());
                              el.value = '';
                            }
                          }}
                          className="px-3 metallic-btn rounded-xl text-xs font-bold transition-all flex items-center gap-1 text-zinc-200"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Create</span>
                        </button>
                      </div>

                      {/* Playlists lists */}
                      <div className="flex flex-col gap-2.5">
                        {Object.keys(playlists).length > 0 ? (
                          Object.keys(playlists).map((plName) => (
                            <div key={plName} className="border border-zinc-850/80 rounded-2xl overflow-hidden bg-zinc-950/20">
                              
                              {/* Playlist name heading row */}
                              <div className="flex justify-between items-center p-3 bg-zinc-900/20 hover:bg-zinc-900/40 transition-colors select-none">
                                <button 
                                  onClick={() => setExpandedPlaylist(expandedPlaylist === plName ? null : plName)}
                                  className="flex-1 text-left flex items-center gap-2 min-w-0"
                                >
                                  <ListMusic className="w-4 h-4 text-zinc-400 flex-shrink-0" />
                                  <span className="text-xs font-bold text-zinc-200 truncate">{plName}</span>
                                  <span className="text-[10px] text-zinc-550 font-medium flex-shrink-0">({playlists[plName]?.length || 0} tracks)</span>
                                </button>
                                
                                <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                                  {playlists[plName]?.length > 0 && (
                                    <button 
                                      onClick={() => {
                                        setQueue(playlists[plName]);
                                        playTrackFromQueue(0, playlists[plName]);
                                        setPlayerPage('player');
                                      }}
                                      className="p-1 bg-zinc-800/40 border border-zinc-700/40 hover:bg-zinc-750 rounded-lg text-zinc-350 hover:text-white transition-all"
                                      title="Play entire playlist"
                                    >
                                      <Play className="w-3 h-3 fill-current" />
                                    </button>
                                  )}
                                  <button 
                                    onClick={() => deletePlaylist(plName)}
                                    className="p-1 hover:bg-red-950/30 text-zinc-650 hover:text-red-400 rounded-lg transition-colors"
                                    title="Delete Playlist"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Playlist Expanded Tracks */}
                              {expandedPlaylist === plName && (
                                <div className="p-2 border-t border-zinc-900 flex flex-col gap-2.5 bg-zinc-950/40">
                                  {playlists[plName] && playlists[plName].length > 0 ? (
                                    playlists[plName].map((track, idx) => (
                                      <div key={`${track.id}-${idx}`} className="flex items-center justify-between p-1.5 hover:bg-zinc-900/50 rounded-xl group transition-all">
                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                          {currentTrack && currentTrack.id === track.id && isPlaying ? (
                                            <div className="flex items-end gap-0.5 h-3.5 w-4 flex-shrink-0 justify-center mr-0.5">
                                              <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.1s', animationDuration: '0.5s' }} />
                                              <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.3s', animationDuration: '0.4s' }} />
                                              <span className="mini-bar animate-pulse-glow" style={{ animationDelay: '0.2s', animationDuration: '0.6s' }} />
                                            </div>
                                          ) : null}
                                          <img 
                                            src={track.thumbnail || `https://img.youtube.com/vi/${track.id}/hqdefault.jpg`} 
                                            alt="Cover" 
                                            className="w-8 h-8 rounded-lg object-cover bg-zinc-950 border border-zinc-800 flex-shrink-0"
                                          />
                                          <div className="min-w-0">
                                            <p className="text-[11px] font-bold text-zinc-200 truncate">{track.title}</p>
                                            <p className="text-[9px] text-zinc-550 truncate">{track.artist}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 ml-2 flex-shrink-0">
                                          <button 
                                            onClick={() => {
                                              setQueue(playlists[plName]);
                                              playTrackFromQueue(idx, playlists[plName]);
                                              setPlayerPage('player');
                                            }}
                                            className="p-1.5 bg-zinc-950/60 hover:bg-zinc-800 border border-zinc-850 rounded-lg text-zinc-400"
                                          >
                                            <Play className="w-2.5 h-2.5 fill-current" />
                                          </button>
                                          <button 
                                            onClick={() => removeTrackFromPlaylist(plName, track.id)}
                                            className="p-1.5 hover:bg-red-950/20 text-zinc-650 hover:text-red-400 rounded-lg"
                                            title="Remove track"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </div>
                                      </div>
                                    ))
                                  ) : (
                                    <p className="text-[10px] text-zinc-550 text-center py-4">No songs in this playlist yet. Add some!</p>
                                  )}
                                </div>
                              )}

                            </div>
                          ))
                        ) : (
                          <p className="text-[11px] text-zinc-500 text-center py-10">No custom playlists created yet.</p>
                        )}
                      </div>

                    </div>
                  )}

                </div>

              </div>

            </div>

            {/* Pagination Indicators inside Card for Sliding Pages */}
            <div className="flex justify-center items-center gap-2 mt-4 select-none">
              <button 
                onClick={() => setPlayerPage('player')}
                className={`h-2 rounded-full transition-all duration-350 ${playerPage === 'player' ? 'bg-zinc-400 w-4 shadow-lg shadow-zinc-400/30' : 'bg-zinc-700 w-2 hover:bg-zinc-500'}`}
                title="Vinyl Player View"
              />
              <button 
                onClick={() => setPlayerPage('lists')}
                className={`h-2 rounded-full transition-all duration-350 ${playerPage === 'lists' ? 'bg-zinc-400 w-4 shadow-lg shadow-zinc-400/30' : 'bg-zinc-700 w-2 hover:bg-zinc-500'}`}
                title="Playlist Discovery View"
              />
            </div>

          </div>

          {/* Right Column: AI Chat Console */}
          <div className="flex flex-col p-6 metallic-card rounded-3xl transition-all duration-500 h-fit">
            
            {/* Header bar */}
            <div className="flex justify-between items-center border-b border-zinc-800 pb-3 mb-3 select-none">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-zinc-400" />
                <span className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase">AI Command Link</span>
                <span className="w-2 h-2 rounded-full bg-zinc-450 animate-pulse ml-1" />
              </div>
              <button 
                onClick={handleClearChat}
                className="p-1.5 hover:bg-zinc-800/50 rounded-lg text-zinc-500 hover:text-zinc-300 transition-colors"
                title="Clear Logs"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            {/* Chat list */}
            <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-3 scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent mb-3">
              {messages.slice(-2).map((msg, index) => (
                <div 
                  key={index} 
                  className={`flex flex-col max-w-[85%] p-3 text-sm shadow-md transition-all duration-300 animate-fade-in ${
                    msg.sender === 'user' 
                      ? 'self-end chat-bubble-user' 
                      : 'self-start chat-bubble-ai'
                  }`}
                >
                  <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>
                </div>
              ))}
              {isChatLoading && (
                <div className="self-start max-w-[85%] chat-bubble-ai p-3 text-sm shadow-md flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                  <span>Configuring instruction...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Action Tiles */}
            <div className="flex gap-2 overflow-x-auto pb-2 mb-1 no-scrollbar max-w-full">
              {[
                { label: '🎵 Chill Lofi', cmd: 'play chill lofi hip hop' },
                { label: '🎸 Metal', cmd: 'play metal' },
                { label: '⏸️ Pause', action: 'pause' },
                { label: '▶️ Play', action: 'resume' },
                { label: '⏭️ Skip', action: 'next' },
                { label: '🔁 Loop', action: 'loop' },
                { label: '🧹 Clear', action: 'clear_queue' }
              ].map((tile, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    if (tile.cmd) {
                      handleSendChat(undefined, tile.cmd);
                    } else if (tile.action) {
                      if (tile.action === 'pause') {
                        playerRef.current?.pause();
                        saveChatHistory([...messages, { sender: 'user', text: '[Pause]' }, { sender: 'ai', text: 'Playback paused.' }]);
                      } else if (tile.action === 'resume') {
                        playerRef.current?.play();
                        saveChatHistory([...messages, { sender: 'user', text: '[Resume]' }, { sender: 'ai', text: 'Playback resumed.' }]);
                      } else if (tile.action === 'next') {
                        handleTrackEnd();
                        saveChatHistory([...messages, { sender: 'user', text: '[Skip]' }, { sender: 'ai', text: 'Skipping track...' }]);
                      } else if (tile.action === 'loop') {
                        const nextState = !isLooping;
                        setIsLooping(nextState);
                        saveChatHistory([...messages, { sender: 'user', text: `[Loop ${nextState ? 'ON' : 'OFF'}]` }, { sender: 'ai', text: `Looping ${nextState ? 'enabled' : 'disabled'}.` }]);
                      } else if (tile.action === 'clear_queue') {
                        setQueue([]);
                        setCurrentQueueIndex(-1);
                        saveChatHistory([...messages, { sender: 'user', text: '[Clear Queue]' }, { sender: 'ai', text: 'Queue cleared.' }]);
                      }
                    }
                  }}
                  className="metallic-btn text-[10px] font-bold px-2.5 py-1.5 rounded-xl whitespace-nowrap flex-shrink-0 cursor-pointer text-zinc-300 hover:text-zinc-100 transition-colors"
                >
                  {tile.label}
                </button>
              ))}
            </div>

            {/* Input Form */}
            <form onSubmit={(e) => handleSendChat(e)} className="flex gap-2 p-1 bg-zinc-950/60 border border-zinc-850 rounded-xl focus-within:border-zinc-500/50 transition-all duration-300">
              <input 
                type="text" 
                placeholder="Ask AI to 'play chillhop', 'loop', 'next'..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={isChatLoading}
                className="flex-1 bg-transparent px-3 py-2 text-sm outline-none border-none placeholder:text-zinc-600 text-zinc-200 disabled:text-zinc-700"
              />
              <button 
                type="submit" 
                disabled={!chatInput.trim() || isChatLoading}
                className="px-4 py-2 metallic-btn disabled:text-zinc-700 rounded-lg text-xs font-semibold hover:scale-105 active:scale-95 transition-all duration-200 flex items-center gap-1.5 text-zinc-250"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>

          </div>

        </div>

      </div>

      {/* Embedded Native Audio Layer */}
      <AudioPlayer 
        ref={playerRef}
        currentTrack={currentTrack}
        setIsPlaying={setIsPlaying}
        onTrackEnd={handleTrackEnd}
        onProgressUpdate={handleProgressUpdate}
        loop={isLooping}
      />

      {/* Add-to-Playlist Custom Popover Modal Overlay */}
      {activePlaylistModalTrack && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="metallic-card p-6 w-full max-w-sm flex flex-col gap-4 shadow-3xl animate-fade-in text-zinc-100">
            <div className="flex justify-between items-center border-b border-zinc-800 pb-2">
              <h3 className="text-sm font-bold tracking-wider text-zinc-300 uppercase flex items-center gap-1.5">
                <FolderPlus className="w-4 h-4" />
                <span>Add to Playlist</span>
              </h3>
              <button 
                onClick={() => {
                  setActivePlaylistModalTrack(null);
                  setNewPlaylistNameInput('');
                }}
                className="p-1 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-zinc-450 truncate font-semibold">
              Track: <span className="text-zinc-200">"{activePlaylistModalTrack.title}"</span>
            </p>

            {/* List of existing playlists */}
            <div className="flex flex-col gap-2 max-h-40 overflow-y-auto pr-1">
              {Object.keys(playlists).length > 0 ? (
                Object.keys(playlists).map(name => (
                  <button 
                    key={name}
                    onClick={() => addTrackToPlaylist(name, activePlaylistModalTrack)}
                    className="flex justify-between items-center p-2.5 bg-zinc-950/40 hover:bg-zinc-800/40 border border-zinc-850 rounded-xl text-left text-xs font-semibold text-zinc-300 hover:text-zinc-100 transition-all"
                  >
                    <span>{name}</span>
                    <span className="text-[10px] text-zinc-550">({playlists[name]?.length || 0} songs)</span>
                  </button>
                ))
              ) : (
                <p className="text-[11px] text-zinc-500 text-center py-4">No playlists. Create one below!</p>
              )}
            </div>

            {/* Create & Add Input box */}
            <div className="flex gap-2 border-t border-zinc-800 pt-3">
              <input 
                type="text" 
                placeholder="Or new playlist name..."
                value={newPlaylistNameInput}
                onChange={(e) => setNewPlaylistNameInput(e.target.value)}
                className="flex-1 bg-zinc-950/60 border border-zinc-850 px-3 py-2 rounded-xl text-xs outline-none focus:border-zinc-500/50"
              />
              <button 
                onClick={() => {
                  if (newPlaylistNameInput.trim()) {
                    createNewPlaylist(newPlaylistNameInput.trim()).then(() => {
                      addTrackToPlaylist(newPlaylistNameInput.trim(), activePlaylistModalTrack);
                      setNewPlaylistNameInput('');
                    });
                  }
                }}
                disabled={!newPlaylistNameInput.trim()}
                className="px-3 metallic-btn disabled:text-zinc-600 rounded-xl text-xs font-bold transition-all text-zinc-200"
              >
                Create & Add
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .animate-spin {
          animation: spin 15s linear infinite;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fadeIn 0.25s ease-out forwards;
        }
        
        /* CarPlay style Auto-rolling Title marquee animation (back-and-forth scroll) */
        @keyframes marquee {
          0%, 15% { transform: translateX(0); }
          50%, 65% { transform: translateX(-35%); }
          90%, 100% { transform: translateX(0); }
        }
        .animate-marquee {
          display: inline-block;
          white-space: nowrap;
          animation: marquee 10s ease-in-out infinite;
          padding-right: 15%;
        }

        /* Hide scrollbars but keep functionality */
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>
    </div>
  );
}
