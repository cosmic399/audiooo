import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';

interface Track {
  id: string;
  title: string;
  artist: string;
  streamUrl: string;
}

interface AudioPlayerProps {
  currentTrack: Track | null;
  onTrackEnd: () => void;
  onProgressUpdate?: (currentTime: number, duration: number) => void;
  setIsPlaying: (playing: boolean) => void;
  loop?: boolean;
}

export interface AudioPlayerRef {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
}

const AudioPlayer = forwardRef<AudioPlayerRef, AudioPlayerProps>(({ 
  currentTrack, 
  onTrackEnd, 
  onProgressUpdate,
  setIsPlaying,
  loop = false
}, ref) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Sync HTML5 Loop property dynamically
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = loop;
    }
  }, [loop]);

  // Keep references to the latest callbacks to avoid recreating the Audio element on parent re-renders
  const onTrackEndRef = useRef(onTrackEnd);
  const onProgressUpdateRef = useRef(onProgressUpdate);

  useEffect(() => {
    onTrackEndRef.current = onTrackEnd;
    onProgressUpdateRef.current = onProgressUpdate;
  });

  // Initialize the native audio layer once on mount
  useEffect(() => {
    const audio = new Audio();
    audioRef.current = audio;
    
    const handleEnded = () => {
      onTrackEndRef.current();
    };

    const handleTimeUpdate = () => {
      if (onProgressUpdateRef.current && audioRef.current) {
        onProgressUpdateRef.current(audioRef.current.currentTime, audioRef.current.duration || 0);
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
    };

    const handlePause = () => {
      setIsPlaying(false);
    };

    const handleError = (e: any) => {
      console.error("Native HTML5 Audio Error Event:", e);
      if (audio.error) {
        console.error(`Audio Error Details - Code: ${audio.error.code}, Message: ${audio.error.message}`);
      }
      onTrackEndRef.current();
    };

    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('error', handleError);
    
    return () => {
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('error', handleError);
      audio.pause();
      audioRef.current = null;
    };
  }, []);

  // Expose control methods to parent via ref (ensures synchronous call stack on click events)
  useImperativeHandle(ref, () => ({
    play: () => {
      if (audioRef.current && audioRef.current.src) {
        audioRef.current.play()
          .then(() => setIsPlaying(true))
          .catch(err => {
            console.error("Playback execution blocked by browser:", err);
            setIsPlaying(false);
          });
      }
    },
    pause: () => {
      if (audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    },
    seek: (time: number) => {
      if (audioRef.current) {
        audioRef.current.currentTime = time;
      }
    }
  }), [setIsPlaying]);

  // Handle source changes
  useEffect(() => {
    if (!currentTrack || !audioRef.current || !currentTrack.streamUrl) return;

    // Load new track source
    audioRef.current.src = currentTrack.streamUrl;
    audioRef.current.load();

    // Auto-play attempt (might be blocked by browser, handled gracefully)
    audioRef.current.play()
      .then(() => {
        setIsPlaying(true);
        setupMediaSession(currentTrack.title, currentTrack.artist);
      })
      .catch(err => {
        console.warn("Autoplay blocked, waiting for user interaction play click:", err.message);
        setIsPlaying(false);
      });
  }, [currentTrack, setIsPlaying]);

  // Hook directly into the Mobile Browser OS media system
  const setupMediaSession = (title: string, artist: string) => {
    if ('mediaSession' in navigator && audioRef.current) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title,
        artist: artist,
        album: 'AI Runner Console'
      });

      // Bind lock screen hardware buttons
      navigator.mediaSession.setActionHandler('play', () => {
        if (audioRef.current) {
          audioRef.current.play().then(() => setIsPlaying(true));
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (audioRef.current) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
      });
    }
  };

  return (
    <div className="hidden">
      {/* Keeping this element out of the visual DOM completely */}
    </div>
  );
});

AudioPlayer.displayName = 'AudioPlayer';
export default AudioPlayer;
