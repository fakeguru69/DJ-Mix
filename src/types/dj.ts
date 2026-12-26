export type TrackSource = 'demo' | 'local';

export type TransitionTechnique =
  | 'scratch_cut'
  | 'backspin'
  | 'slip_roll'
  | 'fakeout_drop'
  | 'drop_swap'
  | 'double_drop'
  | 'bass_swap'
  | 'echo_out'
  | 'vinyl_brake'
  | 'spiral_riser'
  | 'space_drop'
  | 'dub_brake'
  | 'loop_bridge'
  | 'harmonic_fade';

export type ScratchPattern = 'baby' | 'chirp' | 'flare' | 'crab' | 'stab';

export type MixPersona =
  | 'adaptive'
  | 'open_format'
  | 'club_drop'
  | 'turntablist'
  | 'chill_harmonic';

export type WildnessLevel = 'smooth' | 'club' | 'showcase';

export type LengthMode = 'full' | 'radio' | 'quick';

export type OrderMode =
  | 'ordered'
  | 'random'
  | 'energy_wave'
  | 'bpm_climb'
  | 'harmonic';

export type EntryPoint = 'intro' | 'beat1' | 'drop';

export interface FxLayers {
  riserRoll: boolean;
  subBoom: boolean;
  reverseSwell: boolean;
}

export interface TransitionRecipe {
  technique: TransitionTechnique;
  bars: 1 | 2 | 4 | 8 | 16;
  scratchPattern?: ScratchPattern;
  entryPoint: EntryPoint;
  fx: FxLayers;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  genre: string;
  source: TrackSource;
  demoKey?: 'hiphop' | 'deephouse' | 'techhouse' | 'festival' | 'dnb';
  coverUrl?: string;
  duration: number;
  bpm: number;
  musicalKey: string; // Camelot notation, e.g. 8A
  energyScore: number; // 0..1
  cueInSec: number;
  dropSec: number;
  breakdownSec: number;
  outroStartSec: number;
  waveformPeaks: number[];
  createdAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  orderMode: OrderMode;
  mixPersona: MixPersona;
  wildness: WildnessLevel;
  lengthMode: LengthMode;
  overlapBars: 4 | 8 | 16;
  fxLayers: FxLayers;
  /** Keyed by `${fromTrackId}->${toTrackId}` */
  transitionOverrides: Record<string, TransitionRecipe>;
  createdAt: number;
}

export interface TransitionPlan {
  fromTrackId: string;
  toTrackId: string;
  technique: TransitionTechnique;
  bars: 1 | 2 | 4 | 8 | 16;
  scratchPattern: ScratchPattern;
  entryPoint: EntryPoint;
  fx: FxLayers;
  reason: string;
  isManualOverride: boolean;
  bpmRatio: number;
  harmonicLabel: string;
}

export interface DeckSnapshot {
  trackId: string | null;
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  isLooping: boolean;
  loopBars: number;
  playbackRate: number;
  gain: number;
  role: 'playing' | 'incoming' | 'outgoing' | 'idle';
}

export interface EngineSnapshot {
  isPlaying: boolean;
  isTransitioning: boolean;
  activeTransition: TransitionTechnique | null;
  activeTransitionLabel: string | null;
  transitionProgress: number; // 0..1
  countdownSec: number | null;
  countdownBars: number | null;
  activeDeck: 'A' | 'B';
  crossfader: number; // -1 (A) to +1 (B)
  filterValue: number; // -1 (LPF) to +1 (HPF)
  deckA: DeckSnapshot;
  deckB: DeckSnapshot;
  lastMoveBanner: string | null;
  activePad: string | null;
  audioReady: boolean;
  initializing: boolean;
  loadingLabel: string | null;
}

export interface PlaybookTechnique {
  id: string;
  name: string;
  pillar: string;
  techniqueId?: TransitionTechnique;
  realCraft: string;
  autoBehavior: string;
  semiAutoControl: string;
  bestFor: string;
}
