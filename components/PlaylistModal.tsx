'use client';

import { useState } from 'react';
import { FolderPlus, Plus, X, ListMusic } from 'lucide-react';
import type { Track } from '@/lib/types';

interface PlaylistModalProps {
  track: Track | null;
  playlists: Record<string, Track[]>;
  onClose: () => void;
  onAddTrack: (playlistName: string, track: Track) => Promise<void>;
  onCreateAndAdd: (playlistName: string, track: Track) => Promise<void>;
}

export default function PlaylistModal({
  track,
  playlists,
  onClose,
  onAddTrack,
  onCreateAndAdd,
}: PlaylistModalProps) {
  const [newName, setNewName] = useState('');

  if (!track) return null;

  const playlistNames = Object.keys(playlists);

  const handleCreateAndAdd = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    await onCreateAndAdd(trimmed, track);
    setNewName('');
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="studio-panel rounded-3xl p-6 w-full max-w-md flex flex-col gap-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
              <FolderPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Save to Playlist</h3>
              <p className="text-[11px] text-zinc-400 truncate max-w-[260px]">
                {track.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Existing Playlists */}
        <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-1">
          {playlistNames.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              No playlists yet. Create your first one below.
            </p>
          ) : (
            playlistNames.map((name) => {
              const count = playlists[name]?.length || 0;
              const alreadyIn = playlists[name]?.some((t) => t.id === track.id);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => onAddTrack(name, track)}
                  className="flex items-center justify-between p-3 rounded-2xl studio-surface studio-surface-hover text-left transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ListMusic className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-semibold text-zinc-100 truncate">
                      {name}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 font-mono shrink-0 ml-2">
                    {alreadyIn ? 'Added ✓' : `${count} songs`}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Create New & Add */}
        <div className="flex gap-2 pt-3 border-t border-white/10">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateAndAdd();
            }}
            placeholder="New playlist name..."
            className="flex-1 bg-black/50 border border-white/10 focus:border-emerald-400/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none"
          />
          <button
            type="button"
            onClick={handleCreateAndAdd}
            disabled={!newName.trim()}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create & Add</span>
          </button>
        </div>
      </div>
    </div>
  );
}
