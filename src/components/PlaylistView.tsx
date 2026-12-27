import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Music,
  Play,
  Plus,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { makePairKey, planTransition } from '../audio/transitionEngine';
import { ORDER_MODES, TECHNIQUES } from '../data/djCatalog';
import type { OrderMode, Playlist, Track, TransitionRecipe } from '../types/dj';
import { RecipeModal } from './RecipeModal';

interface PlaylistViewProps {
  playlists: Playlist[];
  activePlaylist: Playlist;
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  uploading: boolean;
  uploadError: string | null;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  onUpdatePlaylist: (id: string, patch: Partial<Playlist>) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onMoveTrack: (playlistId: string, index: number, direction: -1 | 1) => void;
  onPlayTrack: (track: Track) => void;
  onSaveRecipe: (fromId: string, toId: string, recipe: TransitionRecipe | null) => void;
  onImportFiles: (files: FileList) => void;
  onDeleteLocalTrack: (trackId: string) => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  playlists,
  activePlaylist,
  tracks,
  currentTrackId,
  isPlaying,
  uploading,
  uploadError,
  onSelectPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  onUpdatePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onMoveTrack,
  onPlayTrack,
  onSaveRecipe,
  onImportFiles,
  onDeleteLocalTrack,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [recipePair, setRecipePair] = useState<{ from: Track; to: Track } | null>(null);

  const trackMap: Record<string, Track> = {};
  tracks.forEach((t) => {
    trackMap[t.id] = t;
  });

  const playlistTracks = activePlaylist.trackIds
    .map((id) => trackMap[id])
    .filter((t): t is Track => Boolean(t));

  const unaddedTracks = tracks.filter((t) => !activePlaylist.trackIds.includes(t.id));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewName('');
    setCreating(false);
  };

  const handleRename = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (trimmed) onRenamePlaylist(activePlaylist.id, trimmed);
    setEditingName(false);
  };

  return (
    <div className="space-y-5">
      {/* Playlist Switcher Strip */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-slate-100">Playlists</h2>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1a202c] px-3.5 text-xs font-semibold text-slate-100 hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 text-[#ff5a36]" />
            New Playlist
          </button>
        </div>

        {creating && (
          <form onSubmit={handleCreate} className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Gym Drops, Road Trip Mix…"
              autoFocus
              className="min-h-[44px] flex-1 rounded-xl border border-white/[0.12] bg-[#0e1118] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#ff5a36] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#ff5a36] px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              Create
            </button>
          </form>
        )}

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {playlists.map((pl) => {
            const active = pl.id === activePlaylist.id;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => onSelectPlaylist(pl.id)}
                className={`min-h-[44px] rounded-xl border px-3.5 text-left text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#ff5a36] bg-[#ff5a36]/15 text-white'
                    : 'border-white/[0.08] bg-[#131720] text-slate-300 hover:border-white/20'
                }`}
              >
                {pl.name}{' '}
                <span className="ml-1 font-mono font-normal tabular-nums text-slate-400">
                  {pl.trackIds.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Playlist Header & Controls */}
      <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#131720] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {editingName ? (
              <form onSubmit={handleRename} className="flex gap-2">
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl border border-white/[0.14] bg-[#0e1118] px-3 text-sm text-white focus:border-[#ff5a36] focus:outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#ff5a36] px-3.5 text-xs font-semibold text-white"
                >
                  Save
                </button>
              </form>
            ) : (
              <>
                <h3 className="font-display text-xl font-semibold text-slate-100">
                  {activePlaylist.name}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {playlistTracks.length} tracks ·{' '}
                  {ORDER_MODES.find((m) => m.id === activePlaylist.orderMode)?.label} ·{' '}
                  {activePlaylist.wildness.charAt(0).toUpperCase() + activePlaylist.wildness.slice(1)} mode
                </p>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setRenameDraft(activePlaylist.name);
                setEditingName((v) => !v);
              }}
              className="min-h-[44px] rounded-xl border border-white/[0.1] px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.05] whitespace-nowrap"
            >
              Rename
            </button>
            {playlists.length > 1 && (
              <button
                type="button"
                aria-label="Delete playlist"
                onClick={() => onDeletePlaylist(activePlaylist.id)}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.1] text-slate-400 hover:border-red-500/40 hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Order Mode + Add Songs + Upload */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 flex-wrap gap-1.5">
            {ORDER_MODES.map((m) => {
              const active = activePlaylist.orderMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdatePlaylist(activePlaylist.id, { orderMode: m.id as OrderMode })}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#38bdf8]/20 text-[#e0f2fe] border border-[#38bdf8]/60'
                      : 'bg-[#0e1118] text-slate-400 border border-white/[0.08] hover:text-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#ff5a36] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#ff6d4c] whitespace-nowrap">
            <Upload className="h-4 w-4" />
            <span>{uploading ? 'Analyzing audio…' : 'Upload Phone Songs'}</span>
            <input
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => setShowLibraryPicker((v) => !v)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#1a202c] px-4 text-xs font-semibold text-slate-100 hover:bg-white/10 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add from Library ({unaddedTracks.length})
          </button>
        </div>

        {uploadError && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {uploadError}
          </p>
        )}

        {/* Library picker drawer */}
        {showLibraryPicker && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0e1118] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Add Songs to {activePlaylist.name}</span>
              <button
                type="button"
                onClick={() => setShowLibraryPicker(false)}
                className="text-xs text-slate-400 hover:text-white min-h-[36px] px-2"
              >
                Done
              </button>
            </div>
            {unaddedTracks.length === 0 ? (
              <p className="py-2 text-xs text-slate-500">
                All library tracks are already in this playlist. Upload more audio files above!
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {unaddedTracks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">{t.title}</p>
                      <p className="font-mono text-[11px] tabular-nums text-slate-500">
                        {t.artist} · {Math.round(t.bpm)} BPM · {t.musicalKey}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAddTrackToPlaylist(activePlaylist.id, t.id)}
                        className="min-h-[44px] rounded-xl bg-[#1a202c] px-3 text-xs font-semibold text-[#38bdf8] hover:bg-white/10"
                      >
                        Add
                      </button>
                      {t.source === 'local' && (
                        <button
                          type="button"
                          aria-label={`Delete ${t.title} from library`}
                          onClick={() => onDeleteLocalTrack(t.id)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activePlaylist.orderMode !== 'ordered' && playlistTracks.length > 1 && (
          <p className="text-xs text-slate-400">
            Songs play in the {ORDER_MODES.find((m) => m.id === activePlaylist.orderMode)?.label} order, not the order listed
            here. See Play order on the Player tab. Choose In Order to set your own order, move songs and edit each mix.
          </p>
        )}

        {/* Track rows + clickable Layer 3 Transition Connectors */}
        {playlistTracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.12] px-4 py-10 text-center">
            <Music className="mx-auto h-7 w-7 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-slate-200">This playlist is empty</p>
            <p className="mt-1 text-xs text-slate-400">
              Upload MP3/WAV/M4A songs from your device or add demo tracks from the library.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {playlistTracks.map((track, idx) => {
              const isCurrent = track.id === currentTrackId;
              const nextTrack = playlistTracks[idx + 1] ?? null;
              const pairKey = nextTrack ? makePairKey(track.id, nextTrack.id) : null;
              const customRecipe = pairKey ? activePlaylist.transitionOverrides[pairKey] ?? null : null;
              // pairs shown here only play back to back when the order is In Order
              const planned = nextTrack && activePlaylist.orderMode === 'ordered'
                ? planTransition(track, nextTrack, activePlaylist, [])
                : null;

              return (
                <React.Fragment key={`${track.id}-${idx}`}>
                  <div
                    className={`flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors ${
                      isCurrent ? 'bg-[#ff5a36]/12' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      aria-label={`Play ${track.title}`}
                      className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[#1a202c]"
                    >
                      {track.coverUrl ? (
                        <img
                          src={track.coverUrl}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1f2937] to-[#0f172a]">
                          <Music className="h-5 w-5 text-slate-400" />
                        </div>
                      )}
                      {isCurrent && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                          <Play
                            className={`h-4 w-4 text-white ${isPlaying ? 'fill-[#ff5a36] text-[#ff5a36]' : 'fill-white'}`}
                          />
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p
                        className={`truncate text-sm font-semibold ${
                          isCurrent ? 'text-[#ff8f75]' : 'text-slate-100'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-slate-400">
                        {Math.round(track.bpm)} BPM · {track.musicalKey} · {formatTime(track.duration)}
                        {track.source === 'local' ? ' · Local' : ''}
                      </p>
                    </button>

                    <div className="flex items-center shrink-0">
                      {/* moving songs only matters when the listed order is the play order */}
                      {activePlaylist.orderMode === 'ordered' && (
                        <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move ${track.title} up`}
                        onClick={() => onMoveTrack(activePlaylist.id, idx, -1)}
                        className="flex h-11 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-25"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === playlistTracks.length - 1}
                        aria-label={`Move ${track.title} down`}
                        onClick={() => onMoveTrack(activePlaylist.id, idx, 1)}
                        className="flex h-11 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-25"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                        </>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove ${track.title} from playlist`}
                        onClick={() => onRemoveTrackFromPlaylist(activePlaylist.id, track.id)}
                        className="flex h-11 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Layer 3 Transition Connector */}
                  {nextTrack && planned && (
                    <div className="pl-7 sm:pl-14">
                      <button
                        type="button"
                        onClick={() => setRecipePair({ from: track, to: nextTrack })}
                        className="flex min-h-[38px] w-full items-center justify-between gap-2 border-l border-white/[0.1] px-3 py-1.5 text-left transition-colors hover:bg-white/[0.03] rounded-r-lg"
                      >
                        <span className="truncate font-mono text-[11px] text-slate-400">
                          {customRecipe ? 'Custom · ' : 'Auto · '}
                          <span className={customRecipe ? 'text-[#ff8f75] font-semibold' : 'text-slate-300'}>
                            {TECHNIQUES[planned.technique].label}
                          </span>
                          {' · '}
                          {planned.bars} bars · {planned.harmonicLabel}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] font-medium text-[#38bdf8] whitespace-nowrap shrink-0">
                          <Sliders className="h-3 w-3" />
                          Edit
                        </span>
                      </button>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>

      {recipePair && (
        <RecipeModal
          fromTrack={recipePair.from}
          toTrack={recipePair.to}
          existingRecipe={
            activePlaylist.transitionOverrides[makePairKey(recipePair.from.id, recipePair.to.id)] ??
            null
          }
          defaultFx={activePlaylist.fxLayers}
          onClose={() => setRecipePair(null)}
          onSave={(recipe) => {
            onSaveRecipe(recipePair.from.id, recipePair.to.id, recipe);
            setRecipePair(null);
          }}
        />
      )}
    </div>
  );
};
