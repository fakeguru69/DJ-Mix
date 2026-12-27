import React, { useState, type ReactNode } from 'react';
import { MoreHorizontal, Music, Play, Plus, Sliders, Trash2, Upload } from 'lucide-react';
import { makePairKey, planTransition, setStage, STAGE_LABELS } from '../audio/transitionEngine';
import { ORDER_MODES, TECHNIQUES } from '../data/djCatalog';
import type { Playlist, Track, TransitionRecipe } from '../types/dj';
import { formatTime, Sheet } from './common';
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
  /** The order the songs will play in */
  queue: string[];
  onOpenOrder: () => void;
  /** The mix plan, shown above the songs */
  children?: ReactNode;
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
  queue,
  onOpenOrder,
  children,
}) => {
  const [menuId, setMenuId] = useState<string | null>(null);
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

  // show songs as they will play; In Order shows your own list, which can be moved around
  const inOrder = activePlaylist.orderMode === 'ordered';
  const samePlaylist = queue.length === activePlaylist.trackIds.length && queue.every((id) => activePlaylist.trackIds.includes(id));
  const listIds = !inOrder && samePlaylist ? queue : activePlaylist.trackIds;
  const playlistTracks = listIds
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
                  {playlistTracks.length} {playlistTracks.length === 1 ? 'song' : 'songs'} ·{' '}
                  {Math.round(playlistTracks.reduce((sum, t) => sum + t.duration, 0) / 60)} minutes of music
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

        {/* Add songs and play order */}
        <div className="flex flex-wrap gap-2">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#ff5a36] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#ff6d4c] whitespace-nowrap">
            <Upload className="h-4 w-4" />
            <span>{uploading ? 'Adding songs…' : 'Add songs from phone'}</span>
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
            Add from library ({unaddedTracks.length})
          </button>
          <button
            type="button"
            onClick={onOpenOrder}
            className="min-h-[44px] rounded-xl border border-white/[0.12] px-4 text-xs font-semibold text-slate-100 whitespace-nowrap"
          >
            Order: {ORDER_MODES.find((m) => m.id === activePlaylist.orderMode)?.label}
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

        {children}

        {/* Track rows + clickable Layer 3 Transition Connectors */}
        {playlistTracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.12] px-4 py-10 text-center">
            <Music className="mx-auto h-7 w-7 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-slate-200">This playlist is empty</p>
            <p className="mt-1 text-xs text-slate-400">
              Add MP3, WAV or M4A songs from your phone, or add demo songs from the library.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {playlistTracks.map((track, idx) => {
              const isCurrent = track.id === currentTrackId;
              const stage = setStage(listIds, track.id, activePlaylist.orderMode);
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
                        {stage ? `${STAGE_LABELS[stage]} · ` : ''}
                        {Math.round(track.bpm)} BPM · {track.musicalKey} · {formatTime(track.duration)}
                      </p>
                    </button>

                    <button
                      type="button"
                      aria-label={`Options for ${track.title}`}
                      onClick={() => setMenuId(track.id)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-400"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </button>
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

      {menuId &&
        (() => {
          const track = trackMap[menuId];
          const index = activePlaylist.trackIds.indexOf(menuId);
          if (!track || index < 0) return null;
          const row = 'min-h-[48px] w-full rounded-xl border border-white/[0.12] px-4 text-left text-sm font-semibold text-slate-100 disabled:opacity-35';
          const done = (action: () => void) => () => {
            action();
            setMenuId(null);
          };
          return (
            <Sheet title={track.title} onClose={() => setMenuId(null)}>
              <button type="button" className={row} onClick={done(() => onPlayTrack(track))}>
                Play now
              </button>
              {inOrder ? (
                <>
                  <button type="button" className={row} disabled={index === 0} onClick={() => onMoveTrack(activePlaylist.id, index, -1)}>
                    Move up (now number {index + 1})
                  </button>
                  <button type="button" className={row} disabled={index === activePlaylist.trackIds.length - 1} onClick={() => onMoveTrack(activePlaylist.id, index, 1)}>
                    Move down
                  </button>
                </>
              ) : (
                <p className="text-xs text-slate-400">To move songs yourself, set the order to In Order.</p>
              )}
              <button type="button" className={row} onClick={done(() => onRemoveTrackFromPlaylist(activePlaylist.id, track.id))}>
                Remove from this playlist
              </button>
              {track.source === 'local' && (
                <button type="button" className={`${row} !text-red-300`} onClick={done(() => onDeleteLocalTrack(track.id))}>
                  Delete from every playlist and the app
                </button>
              )}
            </Sheet>
          );
        })()}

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
