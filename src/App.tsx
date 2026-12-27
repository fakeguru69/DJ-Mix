import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Disc3,
  ListMusic,
  Music,
  Pause,
  Play,
  Shuffle,
  SkipForward,
  Sliders,
  Upload,
} from 'lucide-react';
import { deleteAudioBlob, loadPersistedState, persistActivePlaylistId, persistPlaylists, persistTracks } from './audio/audioStorage';
import { DjAudioEngine } from './audio/djAudioEngine';
import { buildOrderedQueue, makePairKey, planTransition, setStage } from './audio/transitionEngine';
import { MixSettingsBar } from './components/MixSettingsBar';
import { PerformancePanel } from './components/PerformancePanel';
import { PlaybookView } from './components/PlaybookView';
import { PlaylistView } from './components/PlaylistView';
import { AUTO_PRESET } from './types/presets';
import { MixView } from './components/MixView';
import { NextMixPanel } from './components/NextMixPanel';
import { PlayOrder } from './components/PlayOrder';
import { ANALYSIS_VERSION } from './audio/audioAnalyzer';
import { WaveformCanvas } from './components/WaveformCanvas';
import { ORDER_MODES, QUICK_MIX_TRIGGERS, TECHNIQUES } from './data/djCatalog';
import type {
  EngineSnapshot,
  NextMixPreset,
  Playlist,
  ScratchPattern,
  Track,
  TransitionRecipe,
  TransitionTechnique,
} from './types/dj';

type TabKey = 'player' | 'playlists' | 'fx' | 'playbook';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

const INITIAL_SNAPSHOT: EngineSnapshot = {
  isPlaying: false,
  isTransitioning: false,
  activeTransition: null,
  activeTransitionLabel: null,
  transitionProgress: 0,
  countdownSec: null,
  countdownBars: null,
  activeDeck: 'A',
  crossfader: -1,
  filterValue: 0,
  deckA: {
    trackId: null,
    positionSec: 0,
    durationSec: 0,
    isPlaying: false,
    isLooping: false,
    loopBars: 4,
    playbackRate: 1,
    gain: 1,
    role: 'idle',
  },
  deckB: {
    trackId: null,
    positionSec: 0,
    durationSec: 0,
    isPlaying: false,
    isLooping: false,
    loopBars: 4,
    playbackRate: 1,
    gain: 0,
    role: 'idle',
  },
  lastMoveBanner: null,
  activePad: null,
  audioReady: false,
  initializing: false,
  loadingLabel: null,
};

export default function App() {
  const initial = useMemo(() => loadPersistedState(), []);
  const [tracks, setTracks] = useState<Track[]>(initial.tracks);
  const [playlists, setPlaylists] = useState<Playlist[]>(initial.playlists);
  const [activePlaylistId, setActivePlaylistId] = useState<string>(initial.activePlaylistId);
  const [tab, setTab] = useState<TabKey>('player');
  const [nextPreset, setNextPreset] = useState<NextMixPreset>(AUTO_PRESET);
  const nextPresetRef = useRef<NextMixPreset>(nextPreset);
  nextPresetRef.current = nextPreset;
  const [scratchPattern, setScratchPattern] = useState<ScratchPattern>('chirp');
  const [snapshot, setSnapshot] = useState<EngineSnapshot>(INITIAL_SNAPSHOT);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Empty until a song is loaded, so the app is free to choose the best opener
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);

  // Refs for latest state inside audio callbacks without re-initializing engine
  const tracksRef = useRef<Track[]>(tracks);
  const playlistsRef = useRef<Playlist[]>(playlists);
  const activePlaylistIdRef = useRef<string>(activePlaylistId);
  const queueRef = useRef<string[]>([]);
  const recentMovesRef = useRef<TransitionTechnique[]>([]);
  const engineRef = useRef<DjAudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    tracksRef.current = tracks;
    persistTracks(tracks);
  }, [tracks]);

  useEffect(() => {
    playlistsRef.current = playlists;
    persistPlaylists(playlists);
  }, [playlists]);

  useEffect(() => {
    activePlaylistIdRef.current = activePlaylistId;
    persistActivePlaylistId(activePlaylistId);
  }, [activePlaylistId]);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) ?? playlists[0],
    [playlists, activePlaylistId]
  );

  const trackMap = useMemo(() => {
    const map: Record<string, Track> = {};
    tracks.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [tracks]);

  // Analyse every song one at a time, so ordering and cue points are ready before they are needed
  const [analysisTick, setAnalysisTick] = useState(0);
  const analysisBusyRef = useRef(false);
  const analysisFailedRef = useRef(new Set<string>());
  const waiting = tracks.filter((t) => t.analysisVersion !== ANALYSIS_VERSION && !analysisFailedRef.current.has(t.id));
  const allAnalysed = waiting.length === 0;

  // Keep queue in sync when active playlist, tracks, or order mode changes
  const [queue, setQueue] = useState<string[]>(() =>
    buildOrderedQueue(
      activePlaylist.trackIds,
      Object.fromEntries(tracks.map((t) => [t.id, t])),
      activePlaylist.orderMode,
      currentTrackId ?? undefined
    )
  );

  useEffect(() => {
    const map = Object.fromEntries(tracks.map((t) => [t.id, t]));
    const nextQ = buildOrderedQueue(
      activePlaylist.trackIds,
      map,
      activePlaylist.orderMode,
      currentTrackId && activePlaylist.trackIds.includes(currentTrackId)
        ? currentTrackId
        : undefined
    );
    setQueue(nextQ);
    queueRef.current = nextQ;
    // Re-order when songs change and once every song has been analysed, not on each measurement
  }, [activePlaylist.id, activePlaylist.trackIds, activePlaylist.orderMode, tracks.length, allAnalysed]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  // Initialize real-time dual-deck Web Audio engine once
  useEffect(() => {
    const engine = new DjAudioEngine({
      onSnapshot: (snap) => setSnapshot(snap),
      onTrackAdvanced: (_fromId, toId, tech) => {
        setCurrentTrackId(toId);
        // The one-off choice applies to a single mix
        nextPresetRef.current = AUTO_PRESET;
        setNextPreset(nextPresetRef.current);
        recentMovesRef.current = [tech, ...recentMovesRef.current].slice(0, 3);
      },
      onTrackWaveformReady: (trackId, peaks, duration) => {
        setTracks((prev) =>
          prev.map((t) => (t.id === trackId ? { ...t, waveformPeaks: peaks, duration } : t))
        );
      },
      onTrackAnalyzed: (trackId, patch) => {
        tracksRef.current = tracksRef.current.map((t) => (t.id === trackId ? { ...t, ...patch } : t));
        setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, ...patch } : t)));
      },
      getNextTransitionPlan: (curTrack, forceTechnique) => {
        const pl =
          playlistsRef.current.find((p) => p.id === activePlaylistIdRef.current) ??
          playlistsRef.current[0];
        if (!pl) return null;
        const map: Record<string, Track> = {};
        tracksRef.current.forEach((t) => {
          map[t.id] = t;
        });
        const q = queueRef.current.filter((id) => Boolean(map[id]));
        if (q.length <= 1) return null;
        const idx = q.indexOf(curTrack.id);
        const nextId = q[(idx + 1) % q.length];
        const nextTrack = map[nextId];
        if (!nextTrack || nextTrack.id === curTrack.id) return null;
        const preset = forceTechnique
          ? { ...nextPresetRef.current, techniques: [forceTechnique] }
          : nextPresetRef.current;
        // Use the latest measurements even if the screen has not redrawn yet
        const stage = setStage(q, nextId, pl.orderMode);
        const plan = planTransition(map[curTrack.id] ?? curTrack, nextTrack, pl, recentMovesRef.current, preset, stage);
        return { nextTrack, plan };
      },
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const activeTrack =
    (currentTrackId ? trackMap[currentTrackId] : null) ??
    (queue[0] ? trackMap[queue[0]] : null) ??
    null;

  const nextTrackAndPlan = useMemo(() => {
    if (!activeTrack || queue.length <= 1) return null;
    const idx = queue.indexOf(activeTrack.id);
    const nextId = queue[(idx + 1) % queue.length];
    const nextTrack = trackMap[nextId];
    if (!nextTrack || nextTrack.id === activeTrack.id) return null;
    const stage = setStage(queue, nextId, activePlaylist.orderMode);
    const plan = planTransition(activeTrack, nextTrack, activePlaylist, recentMovesRef.current, nextPreset, stage);
    return { nextTrack, plan };
  }, [activeTrack, queue, trackMap, activePlaylist, nextPreset]);

  const activeDeckSnap = snapshot.activeDeck === 'A' ? snapshot.deckA : snapshot.deckB;

  // Remember the song that is actually loaded, so re-ordering never swaps it out
  useEffect(() => {
    if (activeDeckSnap.trackId && !snapshot.isTransitioning) setCurrentTrackId(activeDeckSnap.trackId);
  }, [activeDeckSnap.trackId, snapshot.isTransitioning]);

  useEffect(() => {
    const track = waiting[0];
    const engine = engineRef.current;
    if (!track || !engine || analysisBusyRef.current || snapshot.isTransitioning) return;
    analysisBusyRef.current = true;
    // a short pause lets the screen redraw between songs
    window.setTimeout(async () => {
      if (!(await engine.analyzeTrack(track))) analysisFailedRef.current.add(track.id);
      analysisBusyRef.current = false;
      setAnalysisTick((n) => n + 1);
    }, 150);
  }, [waiting[0]?.id, analysisTick, snapshot.isTransitioning]);
  const incomingDeckSnap = snapshot.activeDeck === 'A' ? snapshot.deckB : snapshot.deckA;
  const incomingTrack =
    (incomingDeckSnap.trackId && snapshot.isTransitioning
      ? trackMap[incomingDeckSnap.trackId]
      : nextTrackAndPlan?.nextTrack) ?? null;

  // Cue points to draw: the mix that is running, otherwise the one planned next
  const running = engineRef.current?.getRunningMix();
  const cues = running
    ? { outSec: running.startPos, inSec: running.plan.mixInSec }
    : nextTrackAndPlan
    ? { outSec: nextTrackAndPlan.plan.mixOutSec, inSec: nextTrackAndPlan.plan.mixInSec }
    : null;

  // Playlist & track actions
  const updatePlaylist = useCallback((id: string, patch: Partial<Playlist>) => {
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const handleCreatePlaylist = (name: string) => {
    const pl: Playlist = {
      id: `pl-${Date.now()}`,
      name,
      description: 'Custom Auto-DJ playlist.',
      trackIds: [],
      orderMode: 'arc',
      mixPersona: 'adaptive',
      wildness: 'club',
      lengthMode: 'radio',
      mixBars: 'auto',
      fxLayers: { riserRoll: true, subBoom: true, reverseSwell: true },
      transitionOverrides: {},
      createdAt: Date.now(),
    };
    setPlaylists((prev) => [...prev, pl]);
    setActivePlaylistId(pl.id);
  };

  const handleDeletePlaylist = (id: string) => {
    setPlaylists((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((p) => p.id !== id);
      if (activePlaylistId === id) {
        setActivePlaylistId(next[0].id);
        setCurrentTrackId(null);
      }
      return next;
    });
  };

  const handleAddTrackToPlaylist = (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId && !p.trackIds.includes(trackId)
          ? { ...p, trackIds: [...p.trackIds, trackId] }
          : p
      )
    );
  };

  const handleRemoveTrackFromPlaylist = (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
          : p
      )
    );
  };

  const handleMoveTrack = (playlistId: string, index: number, direction: -1 | 1) => {
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const target = index + direction;
        if (target < 0 || target >= p.trackIds.length) return p;
        const arr = [...p.trackIds];
        [arr[index], arr[target]] = [arr[target], arr[index]];
        return { ...p, trackIds: arr };
      })
    );
  };

  const handleSaveRecipe = (fromId: string, toId: string, recipe: TransitionRecipe | null) => {
    const key = makePairKey(fromId, toId);
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== activePlaylist.id) return p;
        const overrides = { ...p.transitionOverrides };
        if (recipe) overrides[key] = recipe;
        else delete overrides[key];
        return { ...p, transitionOverrides: overrides };
      })
    );
  };

  const handleImportFiles = async (files: FileList) => {
    if (!engineRef.current) return;
    setUploading(true);
    setUploadError(null);
    const { tracks: imported, failed } = await engineRef.current.importLocalFiles(files);
    if (imported.length > 0) {
      setTracks((prev) => [...prev, ...imported]);
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === activePlaylist.id
            ? { ...p, trackIds: [...p.trackIds, ...imported.map((t) => t.id)] }
            : p
        )
      );
    }
    if (failed.length > 0) {
      setUploadError(`Could not decode: ${failed.join(', ')}. Use MP3, WAV, M4A, OGG, or FLAC.`);
    }
    setUploading(false);
  };

  const handleDeleteLocalTrack = async (trackId: string) => {
    await deleteAudioBlob(trackId);
    engineRef.current?.removeTrackCache(trackId);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    setPlaylists((prev) =>
      prev.map((p) => ({
        ...p,
        trackIds: p.trackIds.filter((id) => id !== trackId),
      }))
    );
  };

  const handlePlayTrack = async (track: Track) => {
    setCurrentTrackId(track.id);
    await engineRef.current?.playTrack(track, track.cueInSec);
  };

  const handleMixNow = async (tech?: TransitionTechnique) => {
    if (!engineRef.current) return;
    if (!snapshot.isPlaying && activeTrack) {
      await engineRef.current.playTrack(activeTrack, Math.max(0, activeTrack.dropSec - 2));
      await engineRef.current.mixNowWith(tech, scratchPattern);
      return;
    }
    await engineRef.current.mixNowWith(tech, scratchPattern);
  };

  const handleDemoFromPlaybook = async (tech: TransitionTechnique) => {
    setTab('player');
    await handleMixNow(tech);
  };

  const cycleQuickOrder = () => {
    const orderCycle = ORDER_MODES.map((m) => m.id);
    const idx = orderCycle.indexOf(activePlaylist.orderMode);
    const next = orderCycle[(idx + 1) % orderCycle.length];
    updatePlaylist(activePlaylist.id, { orderMode: next });
  };

  const navItems: { id: TabKey; label: string; icon: React.ReactNode }[] = [
    { id: 'player', label: 'Player', icon: <Disc3 className="h-[21px] w-[21px]" /> },
    { id: 'playlists', label: 'Playlists', icon: <ListMusic className="h-[21px] w-[21px]" /> },
    { id: 'fx', label: 'FX Deck', icon: <Sliders className="h-[21px] w-[21px]" /> },
    { id: 'playbook', label: 'Playbook', icon: <BookOpen className="h-[21px] w-[21px]" /> },
  ];

  return (
    <div className="min-h-screen bg-[#0b0d11] text-[#f1f5f9]">
      {/* Hidden shared file input for top bar upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Compact Top Bar (52px on mobile, 3-zone contract on desktop) */}
      <header className="sticky top-0 z-30 h-[52px] border-b border-white/[0.08] bg-[#0b0d11]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setTab('player')}
            className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            CueFlow
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'text-slate-100 underline decoration-[#ff5a36] decoration-2 underline-offset-8'
                    : 'hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#ff5a36] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#ff6d4c] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? 'Analyzing…' : 'Import Audio'}</span>
          </button>
        </div>
      </header>

      {/* Main Content Canvas (bottom padding keeps content clear of fixed mobile tab bar) */}
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-10">
        {/* Live transient status feedback (only shown when actively doing a move or loading) */}
        {(snapshot.loadingLabel || snapshot.lastMoveBanner) && (
          <div className="mb-4 rounded-xl border border-white/[0.1] bg-[#131720] px-4 py-2.5 text-xs font-medium text-slate-200">
            {snapshot.loadingLabel ?? snapshot.lastMoveBanner}
          </div>
        )}

        {!allAnalysed && (
          <div className="mb-4 rounded-xl border border-white/[0.1] bg-[#131720] px-4 py-2.5 text-xs font-medium text-slate-200">
            Analysing your songs: {tracks.length - waiting.length} of {tracks.length} done. The play order updates when this finishes.
          </div>
        )}

        {tab === 'player' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left / Center Primary Console */}
            <div className="space-y-5 lg:col-span-7">
              {/* Now Playing Card */}
              <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#131720] p-4 sm:p-5">
                <div className="flex items-center gap-4">
                  <div className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-2xl bg-[#1a202c]">
                    {activeTrack?.coverUrl ? (
                      <img
                        src={activeTrack.coverUrl}
                        alt={activeTrack.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1f2937] to-[#0f172a]">
                        <Music className="h-8 w-8 text-slate-400" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-xs text-slate-400">{activePlaylist.name}</p>
                    <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-100 truncate">
                      {activeTrack?.title ?? 'Select a Track'}
                    </h1>
                    <p className="truncate text-sm text-slate-400">
                      {activeTrack?.artist ?? 'Add songs inside Playlists'}
                    </p>
                    {activeTrack && (
                      <p className="font-mono text-xs tabular-nums text-slate-300">
                        {Math.round(activeTrack.bpm)} BPM · {activeTrack.musicalKey} · {activeTrack.genre}
                      </p>
                    )}
                  </div>
                </div>

                {/* Dual-Deck Live Waveforms */}
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#ff8f75]">
                        Playing · {activeTrack?.title ?? '—'}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {formatTime(activeDeckSnap.positionSec)} /{' '}
                        {formatTime(activeDeckSnap.durationSec || activeTrack?.duration || 0)}
                      </span>
                    </div>
                    <WaveformCanvas
                      track={activeTrack}
                      positionSec={activeDeckSnap.positionSec}
                      durationSec={activeDeckSnap.durationSec || activeTrack?.duration || 0}
                      accentColor="#ff5a36"
                      label="Current track waveform — tap to seek"
                      onSeek={(sec) => engineRef.current?.seekActiveDeck(sec)}
                      height={68}
                      cue={cues ? { sec: cues.outSec, label: 'CUE OUT' } : undefined}
                    />
                  </div>

                  {incomingTrack && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-[#7dd3fc]">
                          Up Next · {incomingTrack.title}
                        </span>
                        <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                          {snapshot.isTransitioning && snapshot.activeTransitionLabel
                            ? `${snapshot.activeTransitionLabel} · ${Math.round(snapshot.transitionProgress * 100)}%`
                            : nextTrackAndPlan
                            ? `${TECHNIQUES[nextTrackAndPlan.plan.technique].shortLabel}${
                                snapshot.countdownSec !== null
                                  ? ` in ${Math.max(1, Math.ceil(snapshot.countdownSec))}s`
                                  : ''
                              }`
                            : ''}
                        </span>
                      </div>
                      <WaveformCanvas
                        track={incomingTrack}
                        positionSec={snapshot.isTransitioning ? incomingDeckSnap.positionSec : 0}
                        durationSec={incomingTrack.duration}
                        accentColor="#38bdf8"
                        label="Upcoming track waveform preview"
                        height={68}
                        cue={cues ? { sec: cues.inSec, label: 'CUE IN' } : undefined}
                      />
                    </div>
                  )}
                  {cues && incomingTrack && (
                    <p className="text-xs text-slate-200">
                      Cue-out at <span className="font-mono font-semibold tabular-nums">{formatTime(cues.outSec)}</span> in song 1,
                      cue-in at <span className="font-mono font-semibold tabular-nums">{formatTime(cues.inSec)}</span> in song 2.{' '}
                      {incomingTrack.hasDrop === false
                        ? 'Song 2 has no clear drop.'
                        : `Song 2 drops at ${formatTime(incomingTrack.dropSec)}.`}
                    </p>
                  )}
                </div>

                {/* Compact auto-mix timing selector right inside Player */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">Cue-out point (how long each song plays)</span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0b0d11] p-1">
                    {([
                      { id: 'quick', label: 'Short' },
                      { id: 'radio', label: 'Medium' },
                      { id: 'full', label: 'Full' },
                    ] as const).map((lm) => {
                      const active = activePlaylist.lengthMode === lm.id;
                      return (
                        <button
                          key={lm.id}
                          type="button"
                          onClick={() => updatePlaylist(activePlaylist.id, { lengthMode: lm.id })}
                          className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#1a202c] text-slate-100'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {lm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {nextTrackAndPlan && activeTrack && engineRef.current && (
                  <MixView
                    engine={engineRef.current}
                    from={activeTrack}
                    to={nextTrackAndPlan.nextTrack}
                    plan={nextTrackAndPlan.plan}
                  />
                )}

                {nextTrackAndPlan && activeTrack && (
                  <NextMixPanel
                    from={activeTrack}
                    plan={nextTrackAndPlan.plan}
                    preset={nextPreset}
                    onChange={setNextPreset}
                    positionSec={activeDeckSnap.positionSec}
                    disabled={snapshot.isTransitioning}
                  />
                )}

                <PlayOrder
                  queue={queue}
                  tracks={trackMap}
                  playlist={activePlaylist}
                  currentId={activeTrack?.id ?? null}
                  currentPlan={nextTrackAndPlan?.plan ?? null}
                  recentMoves={recentMovesRef.current}
                />

                {/* Primary Thumb-Friendly Transport Controls */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={cycleQuickOrder}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1a202c] px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap"
                  >
                    <Shuffle className="h-4 w-4 text-[#38bdf8]" />
                    <span>{ORDER_MODES.find((m) => m.id === activePlaylist.orderMode)?.label}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void engineRef.current?.togglePlay(activeTrack)}
                    disabled={!activeTrack || snapshot.initializing}
                    aria-label={snapshot.isPlaying ? 'Pause playback' : 'Start Auto-DJ playback'}
                    className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-full bg-[#ff5a36] text-white transition-transform hover:bg-[#ff6d4c] active:scale-[0.96] disabled:opacity-40"
                  >
                    {snapshot.isPlaying ? (
                      <Pause className="h-6 w-6 fill-white" />
                    ) : (
                      <Play className="h-6 w-6 translate-x-0.5 fill-white" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleMixNow()}
                    disabled={!nextTrackAndPlan || snapshot.isTransitioning}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1a202c] px-2.5 text-xs font-semibold text-slate-100 hover:border-[#ff5a36]/60 hover:bg-[#ff5a36]/15 whitespace-nowrap disabled:opacity-40"
                  >
                    <SkipForward className="h-4 w-4 text-[#ff5a36]" />
                    <span>Mix Now</span>
                  </button>
                </div>

                {/* One-Touch Creative Mix Now Strip right under transport */}
                <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Tap a move to mix at the next 4-bar block</span>
                    <button
                      type="button"
                      onClick={() => setTab('fx')}
                      className="font-medium text-[#38bdf8] hover:text-white"
                    >
                      Open FX Deck
                    </button>
                  </div>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {QUICK_MIX_TRIGGERS.map((item) => (
                      <button
                        key={item.technique}
                        type="button"
                        disabled={!nextTrackAndPlan || snapshot.isTransitioning}
                        onClick={() => void handleMixNow(item.technique)}
                        className="min-h-[44px] rounded-xl border border-white/[0.08] bg-[#0e1118] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[#ff5a36]/70 hover:bg-[#ff5a36]/15 whitespace-nowrap shrink-0 active:scale-[0.97] disabled:opacity-40"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Show full FX deck right below on desktop for spacious dual-column experience */}
              <div className="hidden lg:block">
                <PerformancePanel
                  snapshot={snapshot}
                  activeTrack={activeTrack}
                  scratchPattern={scratchPattern}
                  onScratchPatternChange={setScratchPattern}
                  onMixNow={(tech) => void handleMixNow(tech)}
                  onLivePad={(pad) => void engineRef.current?.triggerLiveFxPad(pad)}
                  onToggleLoop={(bars) => engineRef.current?.toggleLoop(bars)}
                  onSkipToDrop={() => engineRef.current?.skipToDrop()}
                  onFilterChange={(v) => engineRef.current?.setLiveFilter(v)}
                  onCrossfaderChange={(v) => engineRef.current?.setCrossfader(v)}
                  onStartScrub={() => engineRef.current?.startScrub()}
                  onScrubMove={(v) => engineRef.current?.scrubMove(v)}
                  onEndScrub={() => engineRef.current?.endScrub()}
                />
              </div>
            </div>

            {/* Right Column: Auto-DJ Direction + Live Queue */}
            <div className="space-y-5 lg:col-span-5">
              <MixSettingsBar
                playlist={activePlaylist}
                onUpdate={(patch) => updatePlaylist(activePlaylist.id, patch)}
              />

              {/* Compact Upcoming Queue */}
              <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#131720] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">Up Next Queue</h3>
                  <button
                    type="button"
                    onClick={() => setTab('playlists')}
                    className="text-xs font-medium text-[#38bdf8] hover:text-white min-h-[36px] px-1"
                  >
                    Manage Playlists
                  </button>
                </div>

                {queue.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">
                    No songs queued. Add or upload songs in Playlists.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {queue.map((id, idx) => {
                      const t = trackMap[id];
                      if (!t) return null;
                      const isCur = t.id === activeTrack?.id;
                      const nextId = queue[(idx + 1) % queue.length];
                      const nextT = nextId && nextId !== t.id ? trackMap[nextId] : null;
                      const planned = nextT
                        ? planTransition(t, nextT, activePlaylist, [])
                        : null;

                      return (
                        <button
                          key={`${t.id}-${idx}`}
                          type="button"
                          onClick={() => void handlePlayTrack(t)}
                          className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left transition-colors hover:bg-white/[0.03]"
                        >
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#1a202c]">
                            {t.coverUrl ? (
                              <img
                                src={t.coverUrl}
                                alt={t.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Music className="h-4 w-4 text-slate-500" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-sm font-medium ${
                                isCur ? 'text-[#ff8f75]' : 'text-slate-100'
                              }`}
                            >
                              {t.title}
                            </p>
                            <p className="truncate font-mono text-[11px] tabular-nums text-slate-500">
                              {Math.round(t.bpm)} BPM · {t.musicalKey}
                              {planned && isCur
                                ? ` · Next: ${TECHNIQUES[planned.technique].shortLabel}`
                                : ''}
                            </p>
                          </div>
                          {isCur && (
                            <span className="text-[11px] font-medium text-[#ff5a36] shrink-0">
                              Now
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {tab === 'playlists' && (
          <PlaylistView
            playlists={playlists}
            activePlaylist={activePlaylist}
            tracks={tracks}
            currentTrackId={activeTrack?.id ?? null}
            isPlaying={snapshot.isPlaying}
            uploading={uploading}
            uploadError={uploadError}
            onSelectPlaylist={(id) => {
              setActivePlaylistId(id);
              const target = playlists.find((p) => p.id === id);
              if (target?.trackIds[0] && !snapshot.isPlaying) {
                setCurrentTrackId(target.trackIds[0]);
              }
            }}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onRenamePlaylist={(id, name) => updatePlaylist(id, { name })}
            onUpdatePlaylist={updatePlaylist}
            onAddTrackToPlaylist={handleAddTrackToPlaylist}
            onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
            onMoveTrack={handleMoveTrack}
            onPlayTrack={(t) => void handlePlayTrack(t)}
            onSaveRecipe={handleSaveRecipe}
            onImportFiles={(files) => void handleImportFiles(files)}
            onDeleteLocalTrack={(id) => void handleDeleteLocalTrack(id)}
          />
        )}

        {tab === 'fx' && (
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#131720] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-100">
                  {activeTrack?.title ?? 'No track loaded'}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-slate-400">
                  {activeTrack ? `${Math.round(activeTrack.bpm)} BPM · ${activeTrack.musicalKey}` : '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void engineRef.current?.togglePlay(activeTrack)}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#ff5a36] text-white"
              >
                {snapshot.isPlaying ? (
                  <Pause className="h-5 w-5 fill-white" />
                ) : (
                  <Play className="h-5 w-5 translate-x-0.5 fill-white" />
                )}
              </button>
            </div>

            <PerformancePanel
              snapshot={snapshot}
              activeTrack={activeTrack}
              scratchPattern={scratchPattern}
              onScratchPatternChange={setScratchPattern}
              onMixNow={(tech) => void handleMixNow(tech)}
              onLivePad={(pad) => void engineRef.current?.triggerLiveFxPad(pad)}
              onToggleLoop={(bars) => engineRef.current?.toggleLoop(bars)}
              onSkipToDrop={() => engineRef.current?.skipToDrop()}
              onFilterChange={(v) => engineRef.current?.setLiveFilter(v)}
              onCrossfaderChange={(v) => engineRef.current?.setCrossfader(v)}
              onStartScrub={() => engineRef.current?.startScrub()}
              onScrubMove={(v) => engineRef.current?.scrubMove(v)}
              onEndScrub={() => engineRef.current?.endScrub()}
              compact
            />
          </div>
        )}

        {tab === 'playbook' && (
          <PlaybookView onDemoTechnique={(tech) => void handleDemoFromPlaybook(tech)} />
        )}
      </main>

      {/* Fixed Mobile Bottom Tab Bar (64px height, stays under 15% mobile sticky cap with 52px header) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#0b0d11]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#ff5a36]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
