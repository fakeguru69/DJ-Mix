import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronRight, Disc3, ListMusic, MoreHorizontal, NotebookText, Pause, Play, Sliders } from 'lucide-react';
import { deleteAudioBlob, findMissingLocalTracks, loadPersistedState, loadTracksFromIdb, persistActivePlaylistId, persistPlaylists, persistTracks } from './audio/audioStorage';
import { cancelAnalysis } from './audio/analyze';
import { DjAudioEngine } from './audio/djAudioEngine';
import { listenForVoice } from './audio/voice/listen';
import { startListening, stopListening, timesDied } from './audio/voice/listenGuard';
import { BEAT_VERSION, VOICE_VERSION, withVoice } from './audio/voice/voiceMap';
import { buildOrderedQueue, makePairKey, planTransition, scorePair, setStage, keyText } from './audio/transitionEngine';
import { MixNotesView } from './components/MixNotesView';
import { MixSettingsBar } from './components/MixSettingsBar';
import { PerformancePanel } from './components/PerformancePanel';
import { PlaybookView } from './components/PlaybookView';
import { PlaylistView } from './components/PlaylistView';
import { AUTO_PRESET } from './types/presets';
import { DecksView } from './components/DecksView';
import { MixStyleSheet } from './components/MixStyleSheet';
import { OrderLengthSheet } from './components/OrderLengthSheet';
import { PlayerView } from './components/PlayerView';
import { PlayOrder } from './components/PlayOrder';
import { ANALYSIS_VERSION } from './audio/audioAnalyzer';
import { LENGTH_MODES, MIX_STYLES, ORDER_MODES, TECHNIQUES } from './data/djCatalog';
import type {
  EngineSnapshot,
  NextMixPreset,
  Playlist,
  ScratchPattern,
  Track,
  TransitionRecipe,
  TransitionTechnique,
} from './types/dj';

type TabKey = 'player' | 'playlists' | 'more' | 'fx' | 'playbook' | 'notes' | 'settings';

function sameRecording(a: Track, b: Track): boolean {
  return a.id === b.id || a.title.trim().toLowerCase() === b.title.trim().toLowerCase();
}

/** The next different song. A duplicate copy of the one playing is not a mix. */
function nextDifferent(queue: string[], map: Record<string, Track>, current: Track, played: ReadonlySet<string> = new Set()): Track | null {
  if (queue.length <= 1) return null;
  const idx = queue.indexOf(current.id);
  const start = idx < 0 ? 0 : idx + 1;
  const positional = map[queue[(start) % queue.length]];
  const rest = queue
    .map((id) => map[id])
    .filter((t): t is Track => Boolean(t) && !sameRecording(t, current));
  if (!rest.length) return null;
  // a song already heard waits until every other one has had its turn
  const fresh = rest.filter((t) => !played.has(t.id));
  const others = fresh.length ? fresh : rest;
  // Follow the set order when that join can blend. Otherwise take the closest tempo left,
  // so a song nothing else matches does not wrap into something 40 BPM away.
  const positionalOk = positional && others.includes(positional) && scorePair(current, positional) >= 0;
  if (positionalOk) return positional;
  return others.slice().sort((a, b) => scorePair(current, b) - scorePair(current, a))[0];
}

const INITIAL_SNAPSHOT: EngineSnapshot = {
  isPlaying: false,
  isTransitioning: false,
  isTransitionScheduled: false,
  activeTransition: null,
  activeTransitionLabel: null,
  transitionProgress: 0,
  countdownSec: null,
  countdownBars: null,
  fireAtSec: null,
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
    eqLowDb: 0,
    eqMidDb: 0,
    eqHighDb: 0,
    channelVolume: 1,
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
    eqLowDb: 0,
    eqMidDb: 0,
    eqHighDb: 0,
    channelVolume: 1,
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
  // Prefer IndexedDB track list when it exists (survives localStorage clear)
  useEffect(() => {
    void loadTracksFromIdb().then(async (idbTracks) => {
      const base = idbTracks && idbTracks.length > 0 ? idbTracks : tracksRef.current;
      if (idbTracks && idbTracks.length > 0) setTracks(idbTracks);
      // Drop local tracks whose audio file is gone (deleted from this phone)
      const missing = await findMissingLocalTracks(base);
      if (missing.length === 0) return;
      const drop = new Set(missing);
      setTracks((prev) => prev.filter((t) => !drop.has(t.id)));
      setPlaylists((prev) =>
        prev.map((pl) => ({ ...pl, trackIds: pl.trackIds.filter((id) => !drop.has(id)) }))
      );
    });
  }, []);
  const [playlists, setPlaylists] = useState<Playlist[]>(initial.playlists);
  const [activePlaylistId, setActivePlaylistId] = useState<string>(initial.activePlaylistId);
  const [tab, setTab] = useState<TabKey>('player');
  const [sheet, setSheet] = useState<'style' | 'order' | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const [decksOpen, setDecksOpen] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [tab]);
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
  const teaseUsedRef = useRef(false);
  /** songs already played in this round, so the player does not bounce between two that suit each other */
  const playedRef = useRef(new Set<string>());
  const engineRef = useRef<DjAudioEngine | null>(null);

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
    playedRef.current = new Set();
    persistActivePlaylistId(activePlaylistId);
  }, [activePlaylistId]);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) ?? playlists[0],
    [playlists, activePlaylistId]
  );

  const trackMap = useMemo(() => {
    const map: Record<string, Track> = {};
    tracks.forEach((t) => {
      map[t.id] = withVoice(t);
    });
    return map;
  }, [tracks]);

  // Analyse every song one at a time, so ordering and cue points are ready before they are needed
  const [analysisTick, setAnalysisTick] = useState(0);
  const analysisBusyRef = useRef(false);
  // songs that could not be measured, with the reason
  const analysisFailedRef = useRef(new Map<string, string>());
  const analysisRunRef = useRef(0);
  const waiting = tracks.filter((t) => t.analysisVersion !== ANALYSIS_VERSION && !analysisFailedRef.current.has(t.id));
  const allAnalysed = waiting.length === 0;

  // Then listen to each song for singing, beats, key and sections, also one at a time. It runs off the main thread, so music can play.
  const [listenTick, setListenTick] = useState(0);
  const [analysisSeconds, setAnalysisSeconds] = useState(0);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const listenBusyRef = useRef(false);
  const listenFailedRef = useRef(new Set<string>());
  const toHear = tracks.filter((t) => t.source === 'local' && (t.voiceVersion !== VOICE_VERSION || t.beatVersion !== BEAT_VERSION) && !listenFailedRef.current.has(t.id));
  const songCount = tracks.filter((t) => t.source === 'local').length;

  // Keep queue in sync when active playlist, tracks, or order mode changes
  const [queue, setQueue] = useState<string[]>(() =>
    buildOrderedQueue(
      activePlaylist.trackIds,
      Object.fromEntries(tracks.map((t) => [t.id, t])),
      activePlaylist.orderMode
    )
  );

  // Rebuild the queue when the measured tempo or key of a song in this playlist changes,
  // not only when every song in the library has finished. A song still waiting used to
  // freeze the order at the upload sequence.
  const orderKey = activePlaylist.trackIds
    .map((id) => {
      const t = trackMap[id];
      return t ? `${id}:${Math.round(t.bpm)}:${t.musicalKey}:${t.key2 ?? ''}:${t.analysisVersion ?? 0}` : id;
    })
    .join('|');

  useEffect(() => {
    const map = Object.fromEntries(tracks.map((t) => [t.id, t]));
    const nextQ = buildOrderedQueue(
      activePlaylist.trackIds,
      map,
      activePlaylist.orderMode
    );
    setQueue(nextQ);
    queueRef.current = nextQ;
  }, [activePlaylist.id, activePlaylist.orderMode, orderKey]);

  useEffect(() => {
    teaseUsedRef.current = false;
  }, [activePlaylist.id]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  // Initialize real-time dual-deck Web Audio engine once
  useEffect(() => {
    const engine = new DjAudioEngine({
      onSnapshot: (snap) => setSnapshot(snap),
      onTrackAdvanced: (fromId, toId, tech) => {
        setCurrentTrackId(toId);
        playedRef.current.add(fromId);
        // everything has had its turn: a new round
        if (queueRef.current.every((id) => id === toId || playedRef.current.has(id))) playedRef.current = new Set([fromId]);
        // The one-off choice applies to a single mix
        nextPresetRef.current = AUTO_PRESET;
        setNextPreset(nextPresetRef.current);
        recentMovesRef.current = [tech, ...recentMovesRef.current].slice(0, 3);
        if (tech === 'drop_tease') teaseUsedRef.current = true;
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
          map[t.id] = withVoice(t);
        });
        const q = queueRef.current.filter((id) => Boolean(map[id]));
        const nextTrack = nextDifferent(q, map, map[curTrack.id] ?? curTrack, playedRef.current);
        if (!nextTrack) return null;
        const preset = forceTechnique
          ? { ...nextPresetRef.current, techniques: [forceTechnique] }
          : nextPresetRef.current;
        // Use the latest measurements even if the screen has not redrawn yet
        const stage = setStage(q, nextTrack.id, pl.orderMode);
        const plan = planTransition(map[curTrack.id] ?? curTrack, nextTrack, pl, recentMovesRef.current, preset, stage, teaseUsedRef.current, engine.heardFrom(curTrack.id));
        return { nextTrack, plan };
      },
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // AudioContext may be suspended by the OS while the app is backgrounded.
  // Reconcile the visible playback state on return, but leave resumption to
  // the user's Play gesture where mobile browsers require one.
  useEffect(() => {
    const recoverForegroundState = () => {
      if (document.visibilityState === 'visible') {
        engineRef.current?.handleAppVisibilityRestored();
      }
    };
    document.addEventListener('visibilitychange', recoverForegroundState);
    window.addEventListener('pageshow', recoverForegroundState);
    return () => {
      document.removeEventListener('visibilitychange', recoverForegroundState);
      window.removeEventListener('pageshow', recoverForegroundState);
    };
  }, []);

  const activeTrack =
    (currentTrackId ? trackMap[currentTrackId] : null) ??
    (queue[0] ? trackMap[queue[0]] : null) ??
    null;

  const nextTrackAndPlan = useMemo(() => {
    if (!activeTrack || queue.length <= 1) return null;
    const nextTrack = nextDifferent(queue, trackMap, activeTrack, playedRef.current);
    if (!nextTrack) return null;
    const stage = setStage(queue, nextTrack.id, activePlaylist.orderMode);
    const plan = planTransition(activeTrack, nextTrack, activePlaylist, recentMovesRef.current, nextPreset, stage, teaseUsedRef.current, engineRef.current?.heardFrom(activeTrack.id));
    return { nextTrack, plan };
  }, [activeTrack, queue, trackMap, activePlaylist, nextPreset]);

  const activeDeckSnap = snapshot.activeDeck === 'A' ? snapshot.deckA : snapshot.deckB;
  const transitionBusy = snapshot.isTransitioning || snapshot.isTransitionScheduled;

  // Remember the song that is actually loaded, so re-ordering never swaps it out
  useEffect(() => {
    if (activeDeckSnap.trackId && !snapshot.isTransitioning) setCurrentTrackId(activeDeckSnap.trackId);
  }, [activeDeckSnap.trackId, snapshot.isTransitioning]);

  useEffect(() => {
    const track = waiting[0];
    const engine = engineRef.current;
    if (!track || !engine || analysisBusyRef.current || transitionBusy) return;
    analysisBusyRef.current = true;
    const run = ++analysisRunRef.current;
    setAnalysisSeconds(0);
    const started = Date.now();
    const timer = window.setInterval(() => setAnalysisSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    void engine.analyzeTrack(track).then((problem) => {
      clearInterval(timer);
      // a skipped song has already handed over to the next one
      if (run !== analysisRunRef.current) return;
      if (problem) analysisFailedRef.current.set(track.id, problem);
      analysisBusyRef.current = false;
      setAnalysisTick((n) => n + 1);
    });
  }, [waiting[0]?.id, analysisTick, transitionBusy]);

  const skipAnalysis = useCallback((trackId: string) => {
    analysisFailedRef.current.set(trackId, 'skipped');
    analysisRunRef.current++;
    cancelAnalysis();
    analysisBusyRef.current = false;
    setAnalysisTick((n) => n + 1);
  }, []);

  const retryAnalysis = useCallback(() => {
    analysisFailedRef.current.clear();
    setAnalysisTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const track = toHear[0];
    if (!track || !allAnalysed || listenBusyRef.current || transitionBusy) return;
    const died = timesDied(track.id);
    if (died >= 2) {
      listenFailedRef.current.add(track.id);
      setListenTick((n) => n + 1);
      return;
    }
    listenBusyRef.current = true;
    setVoiceProgress(0);
    startListening(track.id);
    const voice = track.voiceVersion !== VOICE_VERSION;
    listenForVoice(track.id, setVoiceProgress, { voice, sections: voice && died === 0 }).then((heard) => {
      stopListening();
      listenBusyRef.current = false;
      // not tried again until the app is reopened
      if (!heard?.beats) listenFailedRef.current.add(track.id);
      if (heard) {
        // the beat model's bar lines are better than the section model's, so they go last
        const patch: Partial<Track> = {
          ...heard.structure,
          ...(heard.map === null ? null : { voiceMap: heard.map, voiceVersion: VOICE_VERSION }),
          ...(heard.beats && { downbeats: heard.beats.downbeats, beatVersion: BEAT_VERSION }),
          ...(heard.key && { key2: heard.key }),
          listenProblem: heard.problem || (voice && died > 0 ? 'sections skipped: the app closed while listening to this song before' : undefined),
        };
        tracksRef.current = tracksRef.current.map((t) => (t.id === track.id ? { ...t, ...patch } : t));
        setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, ...patch } : t)));
      }
      setListenTick((n) => n + 1);
    });
  }, [toHear[0]?.id, allAnalysed, listenTick, transitionBusy]);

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
    ? { outSec: snapshot.fireAtSec ?? nextTrackAndPlan.plan.mixOutSec, inSec: nextTrackAndPlan.plan.mixInSec }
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
      lengthMode: 'auto',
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
      setUploadError(`Could not add: ${failed.join(', ')}. Use MP3, WAV, M4A, OGG, or FLAC, no longer than 15 minutes.`);
    }
    setUploading(false);
  };

  const handleDeleteLocalTrack = async (trackId: string) => {
    if (!window.confirm(`Delete "${trackMap[trackId]?.title}" from every playlist and the app? Your phone's own copy stays.`)) return;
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

  /** Plans the next mix with only these moves allowed, for the mix style buttons */
  const planWith = (techniques: TransitionTechnique[]) =>
    planTransition(
      activeTrack!,
      nextTrackAndPlan!.nextTrack,
      activePlaylist,
      recentMovesRef.current,
      { ...nextPreset, techniques },
      setStage(queue, nextTrackAndPlan!.nextTrack.id, activePlaylist.orderMode),
      teaseUsedRef.current
    );

  // like any music player: back to the start of the song first, then the song before
  const handlePrevious = () => {
    if (!activeTrack) return;
    const idx = queue.indexOf(activeTrack.id);
    const before = trackMap[queue[(idx - 1 + queue.length) % queue.length]];
    if (snapshot.isPlaying && (activeDeckSnap.positionSec - activeTrack.cueInSec > 4 || !before)) {
      engineRef.current?.seekActiveDeck(activeTrack.cueInSec);
    } else if (before) void handlePlayTrack(before);
  };

  /** Plays from four bars before the cue-out, so the next mix can be heard straight away */
  const handleJumpToMix = async () => {
    const engine = engineRef.current;
    if (!engine || !activeTrack || !nextTrackAndPlan) return;
    const at = Math.max(0, nextTrackAndPlan.plan.mixOutSec - 4 * (240 / activeTrack.bpm));
    if (!snapshot.isPlaying) await engine.playTrack(activeTrack, at);
    else engine.seekActiveDeck(at);
    setDecksOpen(true);
  };

  const styleLabel = !nextPreset.techniques.length
    ? 'Auto'
    : MIX_STYLES.find((s) => s.moves.length === nextPreset.techniques.length && s.moves.every((m) => nextPreset.techniques.includes(m)))?.label ??
      (nextPreset.techniques.length === 1 ? TECHNIQUES[nextPreset.techniques[0]].shortLabel : 'Your picks');

  const navItems: { id: TabKey; label: string; icon: React.ReactNode }[] = [
    { id: 'player', label: 'Player', icon: <Disc3 className="h-[21px] w-[21px]" /> },
    { id: 'playlists', label: 'Playlists', icon: <ListMusic className="h-[21px] w-[21px]" /> },
    { id: 'more', label: 'More', icon: <MoreHorizontal className="h-[21px] w-[21px]" /> },
  ];
  const moreItems: { id: TabKey; label: string; hint: string; icon: React.ReactNode }[] = [
    { id: 'settings', label: 'Mix settings', hint: 'How bold the automatic mixes get', icon: <Sliders className="h-5 w-5" /> },
    { id: 'fx', label: 'FX Deck', hint: 'Live effects, loops and scratching', icon: <Disc3 className="h-5 w-5" /> },
    { id: 'notes', label: 'Mix notes', hint: 'The rules a mix has to pass', icon: <NotebookText className="h-5 w-5" /> },
    { id: 'playbook', label: 'Playbook', hint: 'What each mixing move does', icon: <BookOpen className="h-5 w-5" /> },
  ];
  const inMore = tab === 'more' || moreItems.some((m) => m.id === tab);
  const planned = nextTrackAndPlan?.plan ?? null;

  const mixPlan = (
    <PlayOrder
      queue={queue}
      tracks={trackMap}
      playlist={activePlaylist}
      currentId={activeTrack?.id ?? null}
      currentPlan={planned}
      recentMoves={recentMovesRef.current}
    />
  );

  return (
    <div className="mx-auto flex h-[100dvh] max-w-md flex-col bg-[#0b0d11] text-[#f1f5f9]">
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 py-2">
        <button type="button" onClick={() => setTab('player')} className="min-h-[44px] shrink-0 text-left">
          <span className="block font-display text-xl font-bold leading-tight text-slate-100">DJ Player</span>
          <span className="block text-[11px] leading-tight text-slate-400">a Fake Guru app</span>
        </button>
        {tab === 'player' && (
          <button
            type="button"
            onClick={() => setTab('playlists')}
            className="min-h-[44px] min-w-0 truncate rounded-full border border-white/[0.12] bg-[#171b24] px-4 text-[13px] font-semibold text-slate-100"
          >
            {activePlaylist.name} ›
          </button>
        )}
      </header>

      <main ref={mainRef} className={`min-h-0 flex-1 px-4 ${tab === 'player' ? 'flex flex-col overflow-hidden pb-1' : 'overflow-y-auto pb-3'}`}>
        {(snapshot.loadingLabel || snapshot.lastMoveBanner) && (
          <p className="mb-2 truncate rounded-xl bg-[#171b24] px-3 py-1.5 text-xs text-slate-200">
            {snapshot.loadingLabel ?? snapshot.lastMoveBanner}
          </p>
        )}
        {!allAnalysed && (
          <div className="mb-2 rounded-xl bg-[#171b24] px-3 py-2 text-xs text-slate-200">
            <div className="mb-1 flex justify-between">
              <span>Analysing music</span>
              <span>{tracks.length - waiting.length} of {tracks.length} done</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-[#38bdf8] transition-all"
                style={{ width: `${Math.max(2, ((tracks.length - waiting.length) / tracks.length) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="truncate text-slate-400">{waiting[0].title} · {analysisSeconds}s</span>
              <button
                type="button"
                onClick={() => skipAnalysis(waiting[0].id)}
                className="shrink-0 rounded-lg border border-white/15 px-3 py-1 text-[11px] font-semibold text-slate-200"
              >
                Skip song
              </button>
            </div>
          </div>
        )}
        {allAnalysed && analysisFailedRef.current.size > 0 && tracks.some((t) => analysisFailedRef.current.has(t.id)) && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-[#171b24] px-3 py-2 text-xs text-amber-200">
            <span className="min-w-0">
              Not analysed:{' '}
              {tracks
                .filter((t) => analysisFailedRef.current.has(t.id))
                .map((t) => `${t.title} (${analysisFailedRef.current.get(t.id)})`)
                .join(', ')}
            </span>
            <button
              type="button"
              onClick={retryAnalysis}
              className="shrink-0 rounded-lg border border-white/15 px-3 py-1 text-[11px] font-semibold text-slate-200"
            >
              Try again
            </button>
          </div>
        )}
        {allAnalysed && toHear.length > 0 && (
          <div className="mb-2 rounded-xl bg-[#171b24] px-3 py-2 text-xs text-slate-200">
            <div className="mb-1 flex justify-between">
              <span>Listening for singing, beats, key and sections</span>
              <span>{songCount - toHear.length} of {songCount} · {voiceProgress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-[#38bdf8] transition-all"
                style={{ width: `${Math.max(2, voiceProgress)}%` }}
              />
            </div>
          </div>
        )}
        {uploadError && tab !== 'playlists' && <p className="mb-2 text-xs text-red-300">{uploadError}</p>}

        {tab === 'player' && (
          <div className="min-h-0 flex-1">
          <PlayerView
            snapshot={snapshot}
            track={activeTrack}
            next={incomingTrack}
            plan={planned}
            cues={cues}
            stage={activeTrack ? setStage(queue, activeTrack.id, activePlaylist.orderMode) : undefined}
            positionSec={activeDeckSnap.positionSec}
            durationSec={activeDeckSnap.durationSec || activeTrack?.duration || 0}
            incomingPositionSec={snapshot.isTransitioning ? incomingDeckSnap.positionSec : 0}
            orderLabel={ORDER_MODES.find((m) => m.id === activePlaylist.orderMode)?.label ?? ''}
            lengthLabel={LENGTH_MODES.find((m) => m.id === activePlaylist.lengthMode)?.label ?? ''}
            styleLabel={styleLabel}
            onOrder={() => setSheet('order')}
            onStyle={() => setSheet('style')}
            onDecks={() => setDecksOpen(true)}
            onAddSongs={() => setTab('playlists')}
            onSeek={(sec) => engineRef.current?.seekActiveDeck(sec)}
            onForward={() => engineRef.current?.seekActiveDeck(activeDeckSnap.positionSec + 10)}
            onToggle={() => void engineRef.current?.togglePlay(activeTrack)}
            onPrevious={handlePrevious}
            onMixNow={() => void handleMixNow()}
          />
          </div>
        )}

        {/* hidden on other tabs so the report is still sent */}
        {tab !== 'playlists' && <div hidden>{mixPlan}</div>}

        {tab === 'playlists' && (
          <PlaylistView
            playlists={playlists}
            activePlaylist={activePlaylist}
            tracks={tracks}
            currentTrackId={activeTrack?.id ?? null}
            isPlaying={snapshot.isPlaying}
            uploading={uploading}
            uploadError={uploadError}
            queue={queue}
            onOpenOrder={() => setSheet('order')}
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
          >
            {mixPlan}
          </PlaylistView>
        )}

        {tab === 'more' && (
          <div className="space-y-2">
            {moreItems.map((m) => (
              <button key={m.id} type="button" onClick={() => setTab(m.id)} className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl bg-[#171b24] px-4 text-left">
                <span className="text-[#38bdf8]">{m.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold text-slate-100">{m.label}</span>
                  <span className="block text-xs text-slate-400">{m.hint}</span>
                </span>
                <ChevronRight className="h-5 w-5 text-slate-500" />
              </button>
            ))}
          </div>
        )}

        {inMore && tab !== 'more' && (
          <button type="button" onClick={() => setTab('more')} className="mb-2 min-h-[44px] text-sm font-bold text-[#38bdf8]">
            ‹ More
          </button>
        )}

        {tab === 'settings' && (
          <MixSettingsBar playlist={activePlaylist} onUpdate={(patch) => updatePlaylist(activePlaylist.id, patch)} />
        )}

        {tab === 'fx' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#171b24] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-100">{activeTrack?.title ?? 'No song loaded'}</p>
                <p className="font-mono text-[11px] tabular-nums text-slate-400">
                  {activeTrack ? `${Math.round(activeTrack.bpm)} BPM · ${keyText(activeTrack)}` : '—'}
                </p>
              </div>
              <button
                type="button"
                aria-label={snapshot.isPlaying ? 'Pause' : 'Play'}
                onClick={() => void engineRef.current?.togglePlay(activeTrack)}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#ff5a36] text-white"
              >
                {snapshot.isPlaying ? <Pause className="h-5 w-5 fill-white" /> : <Play className="h-5 w-5 translate-x-0.5 fill-white" />}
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
              onDeckEqChange={(deck, band, db) => engineRef.current?.setDeckEq(deck, band, db)}
              onChannelVolumeChange={(deck, volume) => engineRef.current?.setChannelVolume(deck, volume)}
              onStartScrub={() => engineRef.current?.startScrub()}
              onScrubMove={(v) => engineRef.current?.scrubMove(v)}
              onEndScrub={() => engineRef.current?.endScrub()}
              compact
            />
          </div>
        )}

        {tab === 'notes' && <MixNotesView />}
        {tab === 'playbook' && <PlaybookView onDemoTechnique={(tech) => void handleDemoFromPlaybook(tech)} />}
      </main>

      {/* FX Deck has its own play button and song title */}
      {tab !== 'player' && tab !== 'fx' && activeTrack && (
        <div className="mx-3 mb-2 flex shrink-0 items-center gap-3 rounded-2xl bg-[#262b37] py-2 pl-4 pr-2">
          <button type="button" onClick={() => setTab('player')} className="min-h-[44px] min-w-0 flex-1 text-left">
            <span className="block truncate text-sm font-bold text-slate-100">{activeTrack.title}</span>
            <span className="block text-xs text-slate-300">
              {snapshot.isTransitioning
                ? 'Mixing now'
                : snapshot.isTransitionScheduled
                ? 'Mix scheduled'
                : snapshot.countdownSec !== null
                ? `Mix in ${Math.ceil(snapshot.countdownSec)} seconds`
                : 'Open the player'}
            </span>
          </button>
          <button
            type="button"
            aria-label={snapshot.isPlaying ? 'Pause' : 'Play'}
            onClick={() => void engineRef.current?.togglePlay(activeTrack)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ff5a36] text-[#111318]"
          >
            {snapshot.isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-0.5 fill-current" />}
          </button>
        </div>
      )}

      <nav aria-label="Primary navigation" className="shrink-0 border-t border-white/[0.08] pb-safe">
        <div className="grid h-[60px] grid-cols-3">
          {navItems.map((item) => {
            const active = item.id === 'more' ? inMore : tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 ${active ? 'text-[#ff5a36]' : 'text-slate-400'}`}
              >
                {item.icon}
                <span className="text-[11px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {decksOpen && nextTrackAndPlan && activeTrack && engineRef.current && (
        <DecksView
          engine={engineRef.current}
          from={activeTrack}
          to={nextTrackAndPlan.nextTrack}
          plan={nextTrackAndPlan.plan}
          preset={nextPreset}
          onChange={setNextPreset}
          positionSec={activeDeckSnap.positionSec}
          disabled={transitionBusy}
          onPickStyle={() => setSheet('style')}
          onJumpToMix={() => void handleJumpToMix()}
          onMixNow={() => void handleMixNow()}
          onClose={() => setDecksOpen(false)}
        />
      )}
      {sheet === 'order' && (
        <OrderLengthSheet playlist={activePlaylist} onUpdate={(patch) => updatePlaylist(activePlaylist.id, patch)} onClose={closeSheet} />
      )}
      {sheet === 'style' && nextTrackAndPlan && activeTrack && (
        <MixStyleSheet
          toTitle={nextTrackAndPlan.nextTrack.title}
          preset={nextPreset}
          onChange={setNextPreset}
          planFor={planWith}
          disabled={transitionBusy}
          onClose={closeSheet}
        />
      )}
    </div>
  );
}
// rebuild 20261229T075750Z
