export type TrackSource = 'demo' | 'local';

export type TransitionTechnique =
  | 'scratch_cut'
  | 'backspin'
  | 'slip_roll'
  | 'fakeout_drop'
  | 'drop_swap'
  | 'drop_tease'
  | 'double_drop'
  | 'bass_swap'
  | 'echo_out'
  | 'vinyl_brake'
  | 'spiral_riser'
  | 'space_drop'
  | 'dub_brake'
  | 'loop_bridge'
  | 'harmonic_fade'
  | 'filter_blend'
  | 'phrase_cut'
  | 'loop_build'
  | 'loop_tighten'
  | 'intro_loop'
  | 'breakdown_swap'
  | 'loop_roll'
  | 'long_eq_blend'
  | 'phrase_fade';

export type ScratchPattern = 'baby' | 'chirp' | 'flare' | 'crab' | 'stab';

export type MixPersona =
  | 'adaptive'
  | 'open_format'
  | 'club_drop'
  | 'turntablist'
  | 'chill_harmonic';

export type WildnessLevel = 'smooth' | 'club' | 'showcase';

/** auto: by set stage; quick, radio, long, full: Short, Medium, Long, Full on screen */
export type LengthMode = 'auto' | 'quick' | 'radio' | 'long' | 'full';

export type OrderMode =
  | 'ordered'
  | 'random'
  | 'energy_wave'
  | 'bpm_climb'
  | 'arc'
  | 'arc'
  | 'harmonic';

export type EntryPoint = 'auto' | 'intro' | 'beat1' | 'drop';

export type MixBars = 1 | 2 | 4 | 8 | 16 | 32;

/** A one-off choice for the very next mix */
export interface NextMixPreset {
  /** Moves the app may choose from; empty means any (Auto) */
  techniques: TransitionTechnique[];
  bars: MixBars | 'auto';
  /** Moves the cue-out by this many 8-bar phrases: negative is earlier */
  cueShift: number;
  /** Moves the cue-in by this many 8-bar phrases: negative is earlier */
  inShift: number;
}

export type MixVerdict = 'works' | 'care' | 'risky';

export interface MixCheckItem {
  label: string;
  level: 'good' | 'care' | 'bad';
  text: string;
}

/** Whether a planned mix will hold up, and why */
export interface MixCheck {
  verdict: MixVerdict;
  items: MixCheckItem[];
  penalty: number;
}

export interface FxLayers {
  riserRoll: boolean;
  subBoom: boolean;
  reverseSwell: boolean;
}

export interface TransitionRecipe {
  technique: TransitionTechnique;
  bars: MixBars;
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
  analysisVersion?: number;
  gridOffsetSec?: number;
  phraseBar?: number;
  barEnergy?: number[];
  barBass?: number[];
  barVocal?: number[];
  /** Where the voice model hears singing: see audio/voice */
  voiceMap?: string;
  voiceVersion?: number;
  /** Seconds at which a new section (verse, chorus, break …) starts, and the first beat of each bar */
  sections?: number[];
  downbeats?: number[];
  /** set once `downbeats` come from the beat model */
  beatVersion?: number;
  /** a second key detector's answer: see keySure */
  key2?: string;
  /** why the last listen left something out */
  listenProblem?: string;
  /** barVocal comes from voiceMap (measured), not from the analyser's guess */
  voiceMapped?: boolean;
  gainTrim?: number;
  /** False when no section jumps in energy enough to count as a drop */
  hasDrop?: boolean;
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
  /** Length of blended mixes; 'auto' lets the app decide */
  mixBars?: MixBars | 'auto';
  fxLayers: FxLayers;
  /** Keyed by `${fromTrackId}->${toTrackId}` */
  transitionOverrides: Record<string, TransitionRecipe>;
  createdAt: number;
}

export interface TransitionPlan {
  fromTrackId: string;
  toTrackId: string;
  technique: TransitionTechnique;
  bars: MixBars;
  /** Position in the outgoing song where the mix starts */
  mixOutSec: number;
  /** Position in the incoming song where it is first heard */
  mixInSec: number;
  /** Playback speed applied to the incoming song while both overlap */
  syncRate: number;
  /** Adds a riser and bass hit to blends (off in Smooth mode) */
  punch: boolean;
  /** How far to turn down melody/vocal range so only one main idea is heard (dB) */
  vocalClashBars?: number;
  midCutDb: number;
  showcase: boolean;
  scratchPattern: ScratchPattern;
  entryPoint: EntryPoint;
  fx: FxLayers;
  reason: string;
  isManualOverride: boolean;
  bpmRatio: number;
  harmonicLabel: string;
  check: MixCheck;
  /** How far the cue-out was moved by hand (in 8-bar phrases) and whether it can move further */
  cueShift: { applied: number; canEarlier: boolean; canLater: boolean };
  /** The same for the cue-in of the next song */
  inShift: { applied: number; canEarlier: boolean; canLater: boolean };
  /** Other moves that were considered, best first */
  alternatives: { technique: TransitionTechnique; verdict: MixVerdict }[];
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
  eq: { lowDb: number; midDb: number; highDb: number };
  reverbSend: number;
  role: 'playing' | 'incoming' | 'outgoing' | 'idle';
}

export type LoopRollRate = '1/4' | '1/8' | '1/16';

export type EchoDivision = '1/2' | '1/4' | '1/8' | '1/8D' | '1/8T' | '1/16';

export interface EngineSnapshot {
  isPlaying: boolean;
  isTransitioning: boolean;
  activeTransition: TransitionTechnique | null;
  activeTransitionLabel: string | null;
  transitionProgress: number; // 0..1
  countdownSec: number | null;
  countdownBars: number | null;
  /** Where the mix will actually start, after a seek. The marker uses this, not the plan. */
  fireAtSec: number | null;
  activeDeck: 'A' | 'B';
  crossfader: number; // -1 (A) to +1 (B)
  filterValue: number; // -1 (LPF) to +1 (HPF)
  echoDivision: EchoDivision;
  echoFeedback: number;
  loopRollRate: LoopRollRate;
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
