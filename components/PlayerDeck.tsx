'use client';

import { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Shuffle,
  Heart,
  FolderPlus,
  Volume2,
  VolumeX,
  Loader2,
  ListMusic,
  Sparkles,
  RefreshCw,
  BarChart2,
  AlertCircle,
  Plus,
  X,
  Disc3,
} from 'lucide-react';
import { formatTime, type Metrics, type Track } from '@/lib/types';

interface PlayerDeckProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  playbackError: string | null;
  progress: { currentTime: number; duration: number };
  isLooping: boolean;
  isShuffled: boolean;
  volume: number;
  isMuted: boolean;
  isLiked: boolean;
  trackMetrics?: Metrics;
  queue: Track[];
  currentQueueIndex: number;
  recommendations: Track[];
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onToggleLoop: () => void;
  onToggleShuffle: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleLike: () => void;
  onOpenPlaylistModal: (track: Track) => void;
  onRetryTrack: () => void;
  onPlayQueueIndex: (index: number) => void;
  onRemoveFromQueue: (index: number) => void;
  onClearQueue: () => void;
  onPlayRecommended: (track: Track) => void;
  onQueueTrack: (track: Track) => void;
}

export default function PlayerDeck({
  currentTrack,
  isPlaying,
  isLoading,
  isBuffering,
  playbackError,
  progress,
  isLooping,
  isShuffled,
  volume,
  isMuted,
  isLiked,
  trackMetrics,
  queue,
  currentQueueIndex,
  recommendations,
  onPlayPause,
  onNext,
  onPrevious,
  onToggleLoop,
  onToggleShuffle,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleLike,
  onOpenPlaylistModal,
  onRetryTrack,
  onPlayQueueIndex,
  onRemoveFromQueue,
  onClearQueue,
  onPlayRecommended,
  onQueueTrack,
}: PlayerDeckProps) {
  const [deckTab, setDeckTab] = useState<'queue' | 'similar'>('queue');

  const duration =
    progress.duration && Number.isFinite(progress.duration) && progress.duration > 0
      ? progress.duration
      : currentTrack?.duration || 0;

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (progress.currentTime / duration) * 100)) : 0;

  const handleBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentTrack || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  return (
    <section className="studio-panel rounded-3xl p-5 sm:p-6 flex flex-col gap-4 h-auto lg:h-[calc(100vh-148px)] lg:min-h-[480px] lg:max-h-[720px] relative overflow-hidden">
      {/* Subtle Ambient Cover Backdrop inside card */}
      {currentTrack && (
        <div
          style={{
            backgroundImage: `url(${
              currentTrack.thumbnail ||
              `https://i.ytimg.com/vi/${currentTrack.id}/hqdefault.jpg`
            })`,
          }}
          className="absolute -top-12 -left-12 -right-12 h-72 bg-cover bg-center blur-3xl opacity-20 pointer-events-none transition-all duration-700"
        />
      )}

      {/* Hero Now Playing Block */}
      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex items-center gap-4">
          {/* Album Art / Disc */}
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 shadow-xl shrink-0">
            {currentTrack ? (
              <>
                <img
                  src={
                    currentTrack.thumbnail ||
                    `https://i.ytimg.com/vi/${currentTrack.id}/hqdefault.jpg`
                  }
                  alt={currentTrack.title}
                  className={`w-full h-full object-cover transition-transform duration-700 ${
                    isPlaying ? 'scale-105' : 'scale-100'
                  }`}
                />
                {isPlaying && !isBuffering && (
                  <div className="absolute bottom-1.5 right-1.5 flex items-end gap-0.5 px-1.5 py-1 rounded-md bg-black/70 backdrop-blur-sm">
                    <span className="w-0.5 h-2.5 bg-emerald-400 rounded-full eq-bar" />
                    <span
                      className="w-0.5 h-3.5 bg-emerald-400 rounded-full eq-bar"
                      style={{ animationDelay: '0.15s' }}
                    />
                    <span
                      className="w-0.5 h-2 bg-emerald-400 rounded-full eq-bar"
                      style={{ animationDelay: '0.3s' }}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-zinc-600">
                <Disc3 className="w-9 h-9" />
              </div>
            )}
          </div>

          {/* Track Meta */}
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                {isLoading || isBuffering
                  ? 'Buffering'
                  : isPlaying
                    ? 'Audio Stream Active'
                    : currentTrack
                      ? 'Paused'
                      : 'Standby'}
              </span>
              {currentTrack?.engine && (
                <span className="text-[10px] font-mono text-zinc-500">
                  via {currentTrack.engine}
                </span>
              )}
            </div>

            <h2 className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-2">
              {currentTrack ? currentTrack.title : 'Pick a track or search YouTube'}
            </h2>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              <span className="truncate max-w-[200px]">
                {currentTrack ? currentTrack.artist : 'Zero-limit audio-only streaming'}
              </span>
              {currentTrack && trackMetrics && (
                <span className="flex items-center gap-1 text-[11px] font-mono text-zinc-500">
                  <BarChart2 className="w-3 h-3 text-emerald-400/80" />
                  <span>
                    {trackMetrics.playCount} plays • {formatTime(trackMetrics.totalTime)}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Quick Track Actions */}
          {currentTrack && (
            <div className="flex flex-col sm:flex-row items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleLike}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  isLiked
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    : 'studio-surface studio-surface-hover text-zinc-400 hover:text-white'
                }`}
                title={isLiked ? 'Remove from favorites' : 'Save to favorites'}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onOpenPlaylistModal(currentTrack)}
                className="p-2 rounded-xl studio-surface studio-surface-hover text-zinc-400 hover:text-white transition-all cursor-pointer"
                title="Add to playlist"
              >
                <FolderPlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onRetryTrack}
                className="p-2 rounded-xl studio-surface studio-surface-hover text-zinc-400 hover:text-emerald-300 transition-all cursor-pointer"
                title="Refresh audio stream"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {/* Inline Error Banner (never silent) */}
        {playbackError && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span className="truncate">{playbackError}</span>
            </div>
            <button
              type="button"
              onClick={onRetryTrack}
              className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-xs font-semibold shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Scrubber Bar */}
        <div className="flex flex-col gap-1.5">
          <div
            onClick={handleBarClick}
            className="w-full h-2 rounded-full bg-white/10 cursor-pointer relative overflow-hidden group"
          >
            {(isLoading || isBuffering) && (
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent animate-pulse" />
            )}
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-150"
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono text-zinc-400">
            <span>{formatTime(progress.currentTime)}</span>
            <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
          </div>
        </div>

        {/* Transport Controls + Volume */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 sm:gap-3 mx-auto sm:mx-0">
            <button
              type="button"
              onClick={onToggleShuffle}
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                isShuffled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
              title="Shuffle queue"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onPrevious}
              disabled={queue.length === 0 || currentQueueIndex <= 0}
              className="p-2.5 rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 disabled:opacity-30 transition-all cursor-pointer disabled:cursor-not-allowed"
              title="Previous track"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onPlayPause}
              disabled={!currentTrack || isLoading}
              className="w-12 h-12 rounded-2xl bg-white hover:bg-emerald-300 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 flex items-center justify-center shadow-lg shadow-emerald-500/10 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:cursor-not-allowed"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading || isBuffering ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={queue.length === 0 || currentQueueIndex >= queue.length - 1}
              className="p-2.5 rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 disabled:opacity-30 transition-all cursor-pointer disabled:cursor-not-allowed"
              title="Next track"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onToggleLoop}
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                isLooping
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
              title="Loop current track"
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          {/* Volume Control */}
          <div className="flex items-center gap-2 mx-auto sm:mx-0">
            <button
              type="button"
              onClick={onToggleMute}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="w-24 h-1.5 rounded-full bg-white/15 accent-emerald-400 studio-range"
              aria-label="Volume"
            />
          </div>
        </div>
      </div>

      {/* Integrated Queue & Similar Discovery Tabs */}
      <div className="relative z-10 flex flex-col flex-1 min-h-0 border-t border-white/10 pt-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/5">
            <button
              type="button"
              onClick={() => setDeckTab('queue')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                deckTab === 'queue'
                  ? 'bg-white/12 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5 text-emerald-400" />
              <span>Up Next</span>
              <span className="text-[10px] font-mono text-zinc-400">({queue.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setDeckTab('similar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                deckTab === 'similar'
                  ? 'bg-white/12 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Similar</span>
              <span className="text-[10px] font-mono text-zinc-400">
                ({recommendations.length})
              </span>
            </button>
          </div>

          {deckTab === 'queue' && queue.length > 0 && (
            <button
              type="button"
              onClick={onClearQueue}
              className="text-[11px] font-medium text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer"
            >
              Clear queue
            </button>
          )}
        </div>

        {/* Scrollable List Body */}
        <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-1.5 min-h-[200px]">
          {deckTab === 'queue' ? (
            queue.length === 0 ? (
              <div className="text-center py-10 text-xs text-zinc-500">
                Queue is empty. Search above or ask the AI Copilot to play something.
              </div>
            ) : (
              queue.map((track, idx) => {
                const active = idx === currentQueueIndex;
                return (
                  <div
                    key={`${track.id}-${idx}`}
                    className={`flex items-center justify-between gap-2 p-2 rounded-2xl transition-all group ${
                      active
                        ? 'bg-emerald-500/15 border border-emerald-500/30'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayQueueIndex(idx)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="w-5 text-center text-[11px] font-mono text-zinc-500 shrink-0">
                        {active && isPlaying ? (
                          <span className="inline-flex items-end gap-0.5 h-3">
                            <span className="w-0.5 h-3 bg-emerald-400 rounded-full eq-bar" />
                            <span
                              className="w-0.5 h-3 bg-emerald-400 rounded-full eq-bar"
                              style={{ animationDelay: '0.2s' }}
                            />
                          </span>
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <img
                        src={
                          track.thumbnail ||
                          `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`
                        }
                        alt=""
                        className="w-9 h-9 rounded-xl object-cover bg-zinc-900 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-semibold truncate ${
                            active ? 'text-emerald-300' : 'text-zinc-200'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-[10px] text-zinc-500 truncate">{track.artist}</p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {track.duration ? (
                        <span className="text-[10px] font-mono text-zinc-500 mr-1 hidden sm:inline">
                          {formatTime(track.duration)}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onOpenPlaylistModal(track)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        title="Add to playlist"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(idx)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Remove from queue"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : recommendations.length === 0 ? (
            <div className="text-center py-10 text-xs text-zinc-500">
              Play any track to discover similar YouTube audio recommendations.
            </div>
          ) : (
            recommendations.map((track) => (
              <div
                key={track.id}
                className="flex items-center justify-between gap-2 p-2 rounded-2xl hover:bg-white/[0.04] transition-all group"
              >
                <button
                  type="button"
                  onClick={() => onPlayRecommended(track)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <img
                    src={
                      track.thumbnail ||
                      `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`
                    }
                    alt=""
                    className="w-9 h-9 rounded-xl object-cover bg-zinc-900 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate">
                      {track.title}
                    </p>
                    <p className="text-[10px] text-zinc-500 truncate">{track.artist}</p>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {track.duration ? (
                    <span className="text-[10px] font-mono text-zinc-500 mr-1 hidden sm:inline">
                      {formatTime(track.duration)}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onQueueTrack(track)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    title="Add to queue"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPlaylistModal(track)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    title="Add to playlist"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
