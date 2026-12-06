'use client';

import { useState } from 'react';
import {
  Heart,
  ListMusic,
  Play,
  Plus,
  Trash2,
  X,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Disc3,
} from 'lucide-react';
import type { Track } from '@/lib/types';

interface LibraryPanelProps {
  likedSongs: Track[];
  playlists: Record<string, Track[]>;
  currentTrackId?: string;
  isPlaying: boolean;
  expandedPlaylist: string | null;
  setExpandedPlaylist: (name: string | null) => void;
  onPlayTrack: (track: Track, listContext?: Track[], index?: number) => void;
  onQueueTrack: (track: Track) => void;
  onCreatePlaylist: (name: string) => Promise<boolean>;
  onDeletePlaylist: (name: string) => void;
  onRemoveTrackFromPlaylist: (playlistName: string, trackId: string) => void;
  onOpenPlaylistModal: (track: Track) => void;
  onUnlikeTrack: (track: Track) => void;
}

export default function LibraryPanel({
  likedSongs,
  playlists,
  currentTrackId,
  isPlaying,
  expandedPlaylist,
  setExpandedPlaylist,
  onPlayTrack,
  onQueueTrack,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveTrackFromPlaylist,
  onOpenPlaylistModal,
  onUnlikeTrack,
}: LibraryPanelProps) {
  const [activeTab, setActiveTab] = useState<'playlists' | 'liked'>('playlists');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  const playlistNames = Object.keys(playlists);

  const handleCreate = async () => {
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    const created = await onCreatePlaylist(trimmed);
    if (created) {
      setNewPlaylistName('');
      setExpandedPlaylist(trimmed);
    }
  };

  return (
    <aside className="studio-panel rounded-3xl p-4 sm:p-5 flex flex-col h-[520px] lg:h-[calc(100vh-148px)] lg:min-h-[480px] lg:max-h-[720px]">
      {/* Header & Tabs */}
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/5 w-full">
          <button
            type="button"
            onClick={() => setActiveTab('playlists')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'playlists'
                ? 'bg-white/12 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5 text-emerald-400" />
            <span>Playlists</span>
            <span className="text-[10px] text-zinc-400 font-mono">({playlistNames.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('liked')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'liked'
                ? 'bg-white/12 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Heart className="w-3.5 h-3.5 text-rose-400" />
            <span>Favorites</span>
            <span className="text-[10px] text-zinc-400 font-mono">({likedSongs.length})</span>
          </button>
        </div>
      </div>

      {/* Playlists Tab */}
      {activeTab === 'playlists' && (
        <div className="flex flex-col flex-1 min-h-0 gap-3">
          {/* Create Playlist Input */}
          <div className="flex gap-2">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreate();
              }}
              placeholder="New playlist name..."
              className="flex-1 min-w-0 bg-black/45 border border-white/10 focus:border-emerald-400/50 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors"
            />
            <button
              type="button"
              onClick={handleCreate}
              disabled={!newPlaylistName.trim()}
              className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          {/* Playlist List */}
          <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-2">
            {playlistNames.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-14 px-4 gap-2">
                <div className="w-11 h-11 rounded-2xl studio-surface flex items-center justify-center text-zinc-500">
                  <ListMusic className="w-5 h-5" />
                </div>
                <p className="text-xs font-medium text-zinc-300">No playlists yet</p>
                <p className="text-[11px] text-zinc-500">
                  Create one above or ask the AI Copilot to make a playlist.
                </p>
              </div>
            ) : (
              playlistNames.map((name) => {
                const tracks = playlists[name] || [];
                const isExpanded = expandedPlaylist === name;
                const isConfirming = confirmDeleteName === name;

                return (
                  <div
                    key={name}
                    className="rounded-2xl studio-surface overflow-hidden transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 p-2.5 hover:bg-white/[0.03] transition-colors">
                      <button
                        type="button"
                        onClick={() => setExpandedPlaylist(isExpanded ? null : name)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-100 truncate">{name}</p>
                          <p className="text-[10px] text-zinc-500">
                            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {tracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onPlayTrack(tracks[0], tracks, 0)}
                            className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 transition-colors cursor-pointer"
                            title="Play playlist"
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                        )}

                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePlaylist(name);
                                setConfirmDeleteName(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-500/25 text-rose-200 text-[10px] font-semibold hover:bg-rose-500/40 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteName(null)}
                              className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteName(name)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Delete playlist"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-white/5 bg-black/25 p-2 flex flex-col gap-1.5">
                        {tracks.length === 0 ? (
                          <p className="text-[11px] text-zinc-500 text-center py-3">
                            Empty playlist. Add tracks using the folder icon.
                          </p>
                        ) : (
                          tracks.map((track, idx) => {
                            const active = currentTrackId === track.id;
                            return (
                              <div
                                key={`${track.id}-${idx}`}
                                className={`flex items-center justify-between gap-2 p-1.5 rounded-xl transition-colors group ${
                                  active ? 'bg-emerald-500/15' : 'hover:bg-white/[0.04]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => onPlayTrack(track, tracks, idx)}
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <img
                                    src={
                                      track.thumbnail ||
                                      `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`
                                    }
                                    alt=""
                                    className="w-8 h-8 rounded-lg object-cover bg-zinc-900 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p
                                      className={`text-[11px] font-semibold truncate ${
                                        active ? 'text-emerald-300' : 'text-zinc-200'
                                      }`}
                                    >
                                      {track.title}
                                    </p>
                                    <p className="text-[10px] text-zinc-500 truncate">
                                      {track.artist}
                                    </p>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveTrackFromPlaylist(name, track.id)}
                                  className="p-1 text-zinc-500 hover:text-rose-400 opacity-70 group-hover:opacity-100 cursor-pointer"
                                  title="Remove from playlist"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Liked Songs Tab */}
      {activeTab === 'liked' && (
        <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-2">
          {likedSongs.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-16 px-4 gap-2">
              <div className="w-11 h-11 rounded-2xl studio-surface flex items-center justify-center text-zinc-500">
                <Disc3 className="w-5 h-5" />
              </div>
              <p className="text-xs font-medium text-zinc-300">No liked tracks yet</p>
              <p className="text-[11px] text-zinc-500">
                Click the heart icon on any track to save it to your favorites.
              </p>
            </div>
          ) : (
            likedSongs.map((track, idx) => {
              const active = currentTrackId === track.id;
              return (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-2 p-2 rounded-2xl transition-all group ${
                    active
                      ? 'bg-emerald-500/15 border border-emerald-500/30'
                      : 'studio-surface studio-surface-hover'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, likedSongs, idx)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <img
                        src={
                          track.thumbnail ||
                          `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`
                        }
                        alt=""
                        className="w-10 h-10 rounded-xl object-cover bg-zinc-900"
                      />
                      {active && isPlaying && (
                        <div className="absolute inset-0 bg-black/50 rounded-xl flex items-end justify-center gap-0.5 pb-1.5">
                          <span className="w-0.5 h-3 bg-emerald-400 rounded-full eq-bar" />
                          <span
                            className="w-0.5 h-3 bg-emerald-400 rounded-full eq-bar"
                            style={{ animationDelay: '0.2s' }}
                          />
                          <span
                            className="w-0.5 h-3 bg-emerald-400 rounded-full eq-bar"
                            style={{ animationDelay: '0.4s' }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-semibold truncate ${
                          active ? 'text-emerald-300' : 'text-zinc-100'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[10px] text-zinc-500 truncate">{track.artist}</p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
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
                    <button
                      type="button"
                      onClick={() => onUnlikeTrack(track)}
                      className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                      title="Remove from favorites"
                    >
                      <Heart className="w-3.5 h-3.5 fill-current" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
