'use client';

import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';

export interface PlayerTrack {
  id: string;
  title: string;
  artist: string;
  streamUrl: string;
  thumbnail?: string;
  duration?: number;
}

interface AudioPlayerProps {
  currentTrack: PlayerTrack | null;
  onTrackEnd: () => void;
  onProgressUpdate?: (currentTime: number, duration: number) => void;
  setIsPlaying: (playing: boolean) => void;
  loop?: boolean;
  volume?: number;
  muted?: boolean;
  onBufferingChange?: (buffering: boolean) => void;
  onPlaybackError?: (message: string) => void;
  onNext?: () => void;
  onPrevious?: () => void;
}

export interface AudioPlayerRef {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  setVolume: (vol: number) => void;
}

const AudioPlayer = forwardRef<AudioPlayerRef, AudioPlayerProps>(
  (
    {
      currentTrack,
      onTrackEnd,
      onProgressUpdate,
      setIsPlaying,
      loop = false,
      volume = 0.85,
      muted = false,
      onBufferingChange,
      onPlaybackError,
      onNext,
      onPrevious,
    },
    ref
  ) => {
    const audioRef = useRef<HTMLAudioElement | null>(null);

    const onTrackEndRef = useRef(onTrackEnd);
    const onProgressUpdateRef = useRef(onProgressUpdate);
    const onBufferingChangeRef = useRef(onBufferingChange);
    const onPlaybackErrorRef = useRef(onPlaybackError);
    const onNextRef = useRef(onNext);
    const onPreviousRef = useRef(onPrevious);
    const setIsPlayingRef = useRef(setIsPlaying);

    useEffect(() => {
      onTrackEndRef.current = onTrackEnd;
      onProgressUpdateRef.current = onProgressUpdate;
      onBufferingChangeRef.current = onBufferingChange;
      onPlaybackErrorRef.current = onPlaybackError;
      onNextRef.current = onNext;
      onPreviousRef.current = onPrevious;
      setIsPlayingRef.current = setIsPlaying;
    });

    // Sync loop property dynamically
    useEffect(() => {
      if (audioRef.current) {
        audioRef.current.loop = loop;
      }
    }, [loop]);

    // Sync volume and muted state dynamically
    useEffect(() => {
      if (audioRef.current) {
        audioRef.current.volume = Math.max(0, Math.min(1, volume));
        audioRef.current.muted = muted;
      }
    }, [volume, muted]);

    // Initialize native HTML5 audio engine once on mount
    useEffect(() => {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = Math.max(0, Math.min(1, volume));
      audio.muted = muted;
      audio.loop = loop;
      audioRef.current = audio;

      const handleEnded = () => {
        onBufferingChangeRef.current?.(false);
        onTrackEndRef.current();
      };

      const handleTimeUpdate = () => {
        if (onProgressUpdateRef.current && audioRef.current) {
          onProgressUpdateRef.current(
            audioRef.current.currentTime,
            audioRef.current.duration || 0
          );
        }
      };

      const handlePlay = () => {
        setIsPlayingRef.current(true);
      };

      const handlePlaying = () => {
        onBufferingChangeRef.current?.(false);
        setIsPlayingRef.current(true);
      };

      const handlePause = () => {
        setIsPlayingRef.current(false);
      };

      const handleWaiting = () => {
        onBufferingChangeRef.current?.(true);
      };

      const handleCanPlay = () => {
        onBufferingChangeRef.current?.(false);
      };

      const handleError = () => {
        onBufferingChangeRef.current?.(false);
        setIsPlayingRef.current(false);
        const code = audio.error?.code;
        const msgMap: Record<number, string> = {
          1: 'Audio loading aborted.',
          2: 'Network error while streaming audio.',
          3: 'Audio decoding failed.',
          4: 'Audio stream unavailable or blocked.',
        };
        const errorMessage =
          (code && msgMap[code]) || audio.error?.message || 'Unable to play audio stream.';
        onPlaybackErrorRef.current?.(errorMessage);
      };

      audio.addEventListener('ended', handleEnded);
      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('play', handlePlay);
      audio.addEventListener('playing', handlePlaying);
      audio.addEventListener('pause', handlePause);
      audio.addEventListener('waiting', handleWaiting);
      audio.addEventListener('canplay', handleCanPlay);
      audio.addEventListener('error', handleError);

      return () => {
        audio.removeEventListener('ended', handleEnded);
        audio.removeEventListener('timeupdate', handleTimeUpdate);
        audio.removeEventListener('play', handlePlay);
        audio.removeEventListener('playing', handlePlaying);
        audio.removeEventListener('pause', handlePause);
        audio.removeEventListener('waiting', handleWaiting);
        audio.removeEventListener('canplay', handleCanPlay);
        audio.removeEventListener('error', handleError);
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        audioRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Expose imperative controls to parent
    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          if (audioRef.current && audioRef.current.src) {
            audioRef.current
              .play()
              .then(() => setIsPlayingRef.current(true))
              .catch((err) => {
                console.warn('Playback blocked by browser:', err?.message || err);
                setIsPlayingRef.current(false);
              });
          }
        },
        pause: () => {
          if (audioRef.current) {
            audioRef.current.pause();
            setIsPlayingRef.current(false);
          }
        },
        seek: (time: number) => {
          if (audioRef.current && Number.isFinite(time)) {
            audioRef.current.currentTime = Math.max(0, time);
          }
        },
        setVolume: (vol: number) => {
          if (audioRef.current) {
            audioRef.current.volume = Math.max(0, Math.min(1, vol));
          }
        },
      }),
      []
    );

    const setupMediaSession = (track: PlayerTrack) => {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

      const artworkSrc =
        track.thumbnail || `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`;

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: 'Audiooo Studio',
        artwork: [
          { src: artworkSrc, sizes: '480x360', type: 'image/jpeg' },
        ],
      });

      navigator.mediaSession.setActionHandler('play', () => {
        audioRef.current?.play().then(() => setIsPlayingRef.current(true)).catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        audioRef.current?.pause();
        setIsPlayingRef.current(false);
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        onNextRef.current?.();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        onPreviousRef.current?.();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (audioRef.current && typeof details.seekTime === 'number') {
          audioRef.current.currentTime = details.seekTime;
        }
      });
    };

    // Load new track when source changes
    useEffect(() => {
      const audio = audioRef.current;
      if (!audio) return;

      if (!currentTrack || !currentTrack.streamUrl) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        onBufferingChangeRef.current?.(false);
        return;
      }

      onBufferingChangeRef.current?.(true);
      audio.src = currentTrack.streamUrl;
      audio.load();

      audio
        .play()
        .then(() => {
          onBufferingChangeRef.current?.(false);
          setIsPlayingRef.current(true);
          setupMediaSession(currentTrack);
        })
        .catch((err: unknown) => {
          onBufferingChangeRef.current?.(false);
          setIsPlayingRef.current(false);
          setupMediaSession(currentTrack);
          const errorName = err instanceof DOMException ? err.name : '';
          if (errorName === 'NotAllowedError') {
            console.warn('Autoplay prevented by browser, awaiting user play gesture.');
          } else {
            const msg =
              err instanceof Error ? err.message : 'Unable to start audio playback.';
            console.warn('Audio playback error:', msg);
          }
        });
    }, [currentTrack]);

    return <div className="hidden" aria-hidden="true" />;
  }
);

AudioPlayer.displayName = 'AudioPlayer';
export default AudioPlayer;
