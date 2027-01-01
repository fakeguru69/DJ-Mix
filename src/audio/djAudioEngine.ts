import { TECHNIQUES } from '../data/djCatalog';
import type {
  DeckSnapshot,
  EngineSnapshot,
  ScratchPattern,
  Track,
  TransitionPlan,
  TransitionTechnique,
} from '../types/dj';
import { ANALYSIS_VERSION } from './audioAnalyzer';
import { decodeSong, measureSong } from './analyze';
import { MixRecorder } from './mixRecorder';
import { deleteAudioBlob, loadAudioBlob, saveAudioBlob } from './audioStorage';
import { renderDemoTrack } from './demoSynth';
import { fitLocalBeat } from './alignment';
import { BLEND_TECHNIQUES, phraseBoundaries } from './transitionEngine';
import { keyLockedCopy } from './keyLock';
import { integrateRateSegments, rateAtSegments, wrapLoopPosition } from './rateMath.mjs';
import { findBestLoopOffset } from './loopMath.mjs';

/** Decoded songs are large; phones run out of memory if all of them are kept */
const MAX_CACHED_SONGS = 3;
/** Schedule mixes this far ahead so they survive slow or background timers */
const LOOKAHEAD_SEC = 3;

interface DeckNodes {
  low: BiquadFilterNode;
  /** Highpass at the bass split. Opens further when the kick is cut. */
  body: BiquadFilterNode;
  body2: BiquadFilterNode;
  /** Lowpass into the bass fader, so a bass swap is a real cut. */
  crossover: BiquadFilterNode;
  /** Second lowpass. Together with crossover this is a 4th-order bass split. */
  bassLp: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  /** Vocal and melody. Held at zero on the incoming deck until the handoff. */
  vocal: GainNode;
  /** Default all-pass path plus fixed-type paths for sample-clocked sweeps. */
  filter: BiquadFilterNode;
  filterHighpass: BiquadFilterNode;
  filterLowpass: BiquadFilterNode;
  filterDryGain: GainNode;
  filterHighpassGain: GainNode;
  filterLowpassGain: GainNode;
  filterMix: GainNode;
  /** Source-level gain allows scheduled loop handoffs without wall-clock source mutation. */
  sourceGain: GainNode;
  gain: GainNode;
  /** Kick and bass only. Muting this is a real bass swap, not a shelf on the whole song. */
  bass: GainNode;
  delaySend: GainNode;
  reverbSend: GainNode;
}

interface PlaybackRateSegment {
  startCtx: number;
  endCtx: number;
  from: number;
  to: number;
  curve: 'linear' | 'exponential';
}

interface ActiveDeckState {
  id: 'A' | 'B';
  nodes: DeckNodes;
  source: AudioBufferSourceNode | null;
  bassSource: AudioBufferSourceNode | null;
  buffer: AudioBuffer | null;
  track: Track | null;
  startedAtCtx: number;
  startOffset: number;
  /** File position this song was heard from. A seek does not move it, so +10s cannot push the mix later. */
  heardFromSec: number;
  playbackRate: number;
  isPlaying: boolean;
  isLooping: boolean;
  loopBars: number;
  loopStartSec: number;
  loopEndSec: number;
  gainValue: number;
  role: 'playing' | 'incoming' | 'outgoing' | 'idle';
  scratchToken: number;
  /** Speed change over time: playbackRate until rampStart, then glides to rampRate by rampEnd */
  rampStartCtx: number;
  rampEndCtx: number;
  rampRate: number;
  /** Additional audio-clock rate segments for manual turntable FX. */
  rateSegments: PlaybackRateSegment[];
}

export interface EngineCallbacks {
  onSnapshot: (snap: EngineSnapshot) => void;
  onTrackAdvanced: (fromTrackId: string, toTrackId: string, technique: TransitionTechnique) => void;
  onTrackWaveformReady: (trackId: string, peaks: number[], duration: number) => void;
  getNextTransitionPlan: (
    currentTrack: Track,
    forceTechnique?: TransitionTechnique
  ) => { nextTrack: Track; plan: TransitionPlan } | null;
  onTrackAnalyzed: (trackId: string, patch: Partial<Track>) => void;
}

function createReverbImpulse(ctx: AudioContext, seconds = 2.6, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    // Deterministic, decorrelated stereo noise: repeatable renders make DSP
    // regression measurements comparable across runs and devices.
    let state = (0x9e3779b9 ^ Math.imul(ch + 1, 0x85ebca6b)) >>> 0;
    for (let i = 0; i < len; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const noise = (state >>> 0) / 0xffffffff * 2 - 1;
      const env = Math.pow(1 - i / len, decay);
      data[i] = noise * env;
    }
  }
  return impulse;
}

function createReversedSlice(ctx: AudioContext, buffer: AudioBuffer, startSec: number, durSec: number): AudioBuffer {
  const sr = buffer.sampleRate;
  const start = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sr)));
  const len = Math.max(256, Math.min(buffer.length - start, Math.floor(durSec * sr)));
  const rev = ctx.createBuffer(buffer.numberOfChannels, len, sr);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = rev.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      dst[i] = src[start + (len - 1 - i)] ?? 0;
    }
  }
  return rev;
}

function createForwardSlice(ctx: AudioContext, buffer: AudioBuffer, startSec: number, durSec: number): AudioBuffer {
  const sr = buffer.sampleRate;
  const start = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sr)));
  const len = Math.max(256, Math.min(buffer.length - start, Math.floor(durSec * sr)));
  const out = ctx.createBuffer(buffer.numberOfChannels, len, sr);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      dst[i] = src[start + i] ?? 0;
    }
  }
  return out;
}

/** Where the kick and bass hand over to the rest of the song. A live filter, not a copied file. */
const BASS_HZ = 150;

/** How loud a stretch of a song is where it is playing properly: the upper part of its half-second levels */
function loudness(buffer: AudioBuffer, fromSec: number, toSec: number): number {
  const data = buffer.getChannelData(0);
  const step = Math.floor(buffer.sampleRate / 2);
  const end = Math.min(data.length, Math.floor(toSec * buffer.sampleRate));
  const levels: number[] = [];
  for (let i = Math.max(0, Math.floor(fromSec * buffer.sampleRate)); i + step <= end; i += step) {
    let sum = 0;
    for (let j = i; j < i + step; j += 4) sum += data[j] * data[j];
    levels.push(Math.sqrt(sum / (step / 4)));
  }
  levels.sort((a, b) => a - b);
  return levels.length ? levels[Math.floor(levels.length * 0.75)] : 0;
}
/** Web Audio interprets Q for lowpass/highpass filters in dB; -3.0103 dB gives a Butterworth section. */
const FLAT_Q = 20 * Math.log10(Math.SQRT1_2);

/** The loudest sample near a cue, which is where a scratch has to grab. */
function transientAt(buffer: AudioBuffer, aroundSec: number): number {
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);
  const center = Math.max(0, Math.min(ch.length - 1, Math.floor(aroundSec * sr)));
  const win = Math.floor(0.05 * sr);
  let best = center;
  let peak = 0;
  const a0 = Math.max(0, center - win);
  const a1 = Math.min(ch.length, center + win);
  for (let i = a0; i < a1; i++) {
    const v = Math.abs(ch[i]);
    if (v > peak) {
      peak = v;
      best = i;
    }
  }
  return Math.max(0, best / sr - 0.012);
}

export class DjAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private recorder: MixRecorder | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  /** Input bus for all deck and master FX sources. */
  private liveFilter: GainNode | null = null;
  private liveFilterDry: BiquadFilterNode | null = null;
  private liveFilterLowpass: BiquadFilterNode | null = null;
  private liveFilterHighpass: BiquadFilterNode | null = null;
  private liveFilterDryGain: GainNode | null = null;
  private liveFilterLowpassGain: GainNode | null = null;
  private liveFilterHighpassGain: GainNode | null = null;
  private liveFilterMix: GainNode | null = null;

  private deckA: ActiveDeckState | null = null;
  private deckB: ActiveDeckState | null = null;
  private activeDeckId: 'A' | 'B' = 'A';

  private bufferCache = new Map<string, AudioBuffer>();
  private bufferLoads = new Map<string, Promise<AudioBuffer | null>>();
  /** The next song with its pitch corrected for the speed it will be mixed at (see keyLock.ts) */
  /** The playing level of each song, once matched to the song it was mixed with */
  private levels = new Map<string, number>();
  private levelOf(track: Track): number {
    return this.levels.get(track.id) ?? track.gainTrim ?? 1;
  }

  private keyLocked: { key: string; rate: number; buffer: AudioBuffer | null } | null = null;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private isPlaying = false;
  private isTransitioning = false;
  private activeTransition: TransitionTechnique | null = null;
  private activeTransitionLabel: string | null = null;
  private transitionStartCtx = 0;
  private transitionDurSec = 0;
  private transitionTimer: number | null = null;
  private pendingTimers: number[] = [];

  private crossfader = -1; // -1 = A, +1 = B
  private filterValue = 0; // -1 = LPF, +1 = HPF
  private lastMoveBanner: string | null = null;
  private bannerTimeout: number | null = null;
  private activePad: string | null = null;
  private preparing = false;
  private warmingId: string | null = null;
  private runningMix: { plan: TransitionPlan; bars: number; startPos: number } | null = null;
  /** Raised whenever the user interrupts, so a mix still being prepared is dropped */
  private generation = 0;
  private contextGeneration = 0;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private wakeLockRequestId = 0;
  private initializing = false;
  private loadingLabel: string | null = null;
  private lastSnapshotTime = 0;
  private chopperActive = false;
  private chopperDeckId: 'A' | 'B' | null = null;
  private chopperLevel = 0;
  private chopperToken = 0;
  private livePadToken = 0;
  /** Seeded noise stream keeps procedural FX repeatable in offline regression renders. */
  private noiseState = 0x6d2b79f5;

  private nextNoiseSample(): number {
    let x = this.noiseState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.noiseState = x >>> 0;
    return (this.noiseState / 0xffffffff) * 2 - 1;
  }

  // Virtual platter scrub state
  /** Extra loop players used during a mix */
  private loopSources: AudioBufferSourceNode[] = [];
  /** One-shot sources are tracked so interrupted transitions cannot leak scheduled FX into the next mix. */
  private transientSources = new Set<AudioScheduledSourceNode>();

  private scrubSource: AudioBufferSourceNode | null = null;
  private scrubGain: GainNode | null = null;
  private scrubFilter: BiquadFilterNode | null = null;
  private scrubFwdBuf: AudioBuffer | null = null;
  private scrubRevBuf: AudioBuffer | null = null;

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
  }

  private ensureContext(): AudioContext {
    let restoreState: { track: Track; buffer: AudioBuffer; position: number; heardFromSec: number } | null = null;
    let restoreFilterValue = this.filterValue;
    let restoreCrossfader = this.crossfader;
    if (this.ctx) {
      if (this.ctx.state === 'closed') {
        restoreFilterValue = this.filterValue;
        restoreCrossfader = this.crossfader;
        if (this.deckA && this.deckB) {
          const active = this.getActiveDeck();
          if (active.track && active.buffer) {
            restoreState = {
              track: active.track,
              buffer: active.buffer,
              position: this.getDeckPosition(active),
              heardFromSec: active.heardFromSec,
            };
          }
        }
        this.dispose();
      } else {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => undefined);
        }
        return this.ctx;
      }
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master chain: Live tension filter -> Soft Compressor/Limiter -> Master Gain -> Output
    // Master live filter uses fixed parallel paths; only gains are automated.
    const liveFilter = ctx.createGain();
    const liveFilterDry = ctx.createBiquadFilter();
    liveFilterDry.type = 'allpass';
    liveFilterDry.frequency.value = 1000;
    liveFilterDry.Q.value = 0.7;
    const liveFilterLowpass = ctx.createBiquadFilter();
    liveFilterLowpass.type = 'lowpass';
    liveFilterLowpass.frequency.value = 20000;
    liveFilterLowpass.Q.value = FLAT_Q;
    const liveFilterHighpass = ctx.createBiquadFilter();
    liveFilterHighpass.type = 'highpass';
    liveFilterHighpass.frequency.value = 20;
    liveFilterHighpass.Q.value = FLAT_Q;
    const liveFilterDryGain = ctx.createGain();
    liveFilterDryGain.gain.value = 1;
    const liveFilterLowpassGain = ctx.createGain();
    liveFilterLowpassGain.gain.value = 0;
    const liveFilterHighpassGain = ctx.createGain();
    liveFilterHighpassGain.gain.value = 0;
    const liveFilterMix = ctx.createGain();
    liveFilter.connect(liveFilterDry);
    liveFilter.connect(liveFilterLowpass);
    liveFilter.connect(liveFilterHighpass);
    liveFilterDry.connect(liveFilterDryGain);
    liveFilterLowpass.connect(liveFilterLowpassGain);
    liveFilterHighpass.connect(liveFilterHighpassGain);
    liveFilterDryGain.connect(liveFilterMix);
    liveFilterLowpassGain.connect(liveFilterMix);
    liveFilterHighpassGain.connect(liveFilterMix);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -4;
    compressor.knee.value = 4;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1;

    // Shared tempo-synced Delay FX bus
    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = 0.375; // 3/4 beat @ 120 default
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'bandpass';
    delayFilter.frequency.value = 1100;
    delayFilter.Q.value = 0.4;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.56;
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(liveFilter);

    // Shared Convolution Reverb FX bus
    const reverbNode = ctx.createConvolver();
    reverbNode.buffer = createReverbImpulse(ctx, 2.4, 2.6);
    const reverbHp = ctx.createBiquadFilter();
    reverbHp.type = 'highpass';
    reverbHp.frequency.value = 320;
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.75;
    reverbNode.connect(reverbHp);
    reverbHp.connect(reverbWet);
    reverbWet.connect(liveFilter);

    // Leave headroom so overlapping songs do not make the limiter pump
    const headroom = ctx.createGain();
    headroom.gain.value = 0.75;
    liveFilterMix.connect(headroom);
    headroom.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
    this.recorder = new MixRecorder(ctx, masterGain);

    this.liveFilter = liveFilter;
    this.liveFilterDry = liveFilterDry;
    this.liveFilterLowpass = liveFilterLowpass;
    this.liveFilterHighpass = liveFilterHighpass;
    this.liveFilterDryGain = liveFilterDryGain;
    this.liveFilterLowpassGain = liveFilterLowpassGain;
    this.liveFilterHighpassGain = liveFilterHighpassGain;
    this.liveFilterMix = liveFilterMix;
    this.compressor = compressor;
    this.masterGain = masterGain;
    this.delayNode = delayNode;
    this.delayFeedback = delayFeedback;
    this.delayFilter = delayFilter;
    this.reverbNode = reverbNode;
    this.reverbWet = reverbWet;

    this.deckA = this.createDeckState('A');
    this.deckB = this.createDeckState('B');
    this.filterValue = restoreFilterValue;
    this.crossfader = restoreCrossfader;
    if (restoreState) {
      const active = this.getActiveDeck();
      active.track = restoreState.track;
      active.buffer = restoreState.buffer;
      active.startOffset = restoreState.position;
      active.heardFromSec = restoreState.heardFromSec;
      active.isLooping = false;
      active.loopBars = 4;
      active.loopStartSec = restoreState.position;
      active.loopEndSec = restoreState.position;
      active.role = 'playing';
      this.resetDeckProcessing(active, this.levelOf(restoreState.track));
    }
    this.setCrossfader(this.crossfader);
    if (Math.abs(this.filterValue) >= 0.05) this.setLiveFilter(this.filterValue);
    return ctx;
  }

  private createDeckState(id: 'A' | 'B'): ActiveDeckState {
    const ctx = this.ctx!;
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 200;
    low.gain.value = 0;
    // Range allows near-kill (-36 dB) like a mixer EQ

    const body = ctx.createBiquadFilter();
    body.type = 'highpass';
    body.frequency.value = BASS_HZ;
    body.Q.value = FLAT_Q;
    // two stages each side of the split (Linkwitz-Riley), so the two halves add back to the original
    const body2 = ctx.createBiquadFilter();
    body2.type = 'highpass';
    body2.frequency.value = BASS_HZ;
    body2.Q.value = FLAT_Q;
    const crossover = ctx.createBiquadFilter();
    crossover.type = 'lowpass';
    crossover.frequency.value = BASS_HZ;
    crossover.Q.value = FLAT_Q;

    const bassLp = ctx.createBiquadFilter();
    bassLp.type = 'lowpass';
    bassLp.frequency.value = BASS_HZ;
    bassLp.Q.value = FLAT_Q;

    const vocal = ctx.createGain();
    vocal.gain.value = 1;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 1.0;
    mid.gain.value = 0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 4600;
    high.gain.value = 0;

    // BiquadFilterNode.type is not an AudioParam. Keep each sweep topology
    // fixed and crossfade its output with the all-pass path on the audio clock.
    const filter = ctx.createBiquadFilter();
    filter.type = 'allpass';
    filter.frequency.value = 1000;
    filter.Q.value = 0.9;

    const filterHighpass = ctx.createBiquadFilter();
    filterHighpass.type = 'highpass';
    filterHighpass.frequency.value = 80;
    filterHighpass.Q.value = FLAT_Q;

    const filterLowpass = ctx.createBiquadFilter();
    filterLowpass.type = 'lowpass';
    filterLowpass.frequency.value = 20000;
    filterLowpass.Q.value = FLAT_Q;

    const filterDryGain = ctx.createGain();
    filterDryGain.gain.value = 1;
    const filterHighpassGain = ctx.createGain();
    filterHighpassGain.gain.value = 0;
    const filterLowpassGain = ctx.createGain();
    filterLowpassGain.gain.value = 0;
    const filterMix = ctx.createGain();

    const sourceGain = ctx.createGain();
    sourceGain.gain.value = 1;

    const gain = ctx.createGain();
    gain.gain.value = id === 'A' ? 1 : 0;

    const bass = ctx.createGain();
    bass.gain.value = 1;
    // Keep the crossover bass path stereo. A mono fold-down here can cancel
    // anti-phase low-frequency content before it reaches the master output.
    crossover.connect(bassLp);
    bassLp.connect(bass);

    const delaySend = ctx.createGain();
    delaySend.gain.value = 0;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0;

    sourceGain.connect(low);
    sourceGain.connect(crossover);

    low.connect(body);
    body.connect(body2);
    body2.connect(mid);
    mid.connect(high);
    high.connect(vocal);
    vocal.connect(filter);
    bass.connect(filter);
    vocal.connect(filterHighpass);
    bass.connect(filterHighpass);
    vocal.connect(filterLowpass);
    bass.connect(filterLowpass);

    filter.connect(filterDryGain);
    filterHighpass.connect(filterHighpassGain);
    filterLowpass.connect(filterLowpassGain);
    filterDryGain.connect(filterMix);
    filterHighpassGain.connect(filterMix);
    filterLowpassGain.connect(filterMix);
    filterMix.connect(gain);
    gain.connect(this.liveFilter!);

    // Post-filter FX sends receive the summed filter paths.
    filterMix.connect(delaySend);
    delaySend.connect(this.delayNode!);
    filterMix.connect(reverbSend);
    reverbSend.connect(this.reverbNode!);

    return {
      id,
      nodes: { low, body, body2, crossover, bassLp, mid, high, vocal, filter, filterHighpass, filterLowpass, filterDryGain, filterHighpassGain, filterLowpassGain, filterMix, sourceGain, gain, bass, delaySend, reverbSend },
      source: null,
      bassSource: null,
      buffer: null,
      track: null,
      startedAtCtx: 0,
      startOffset: 0,
      heardFromSec: 0,
      playbackRate: 1,
      isPlaying: false,
      isLooping: false,
      loopBars: 4,
      loopStartSec: 0,
      loopEndSec: 0,
      gainValue: id === 'A' ? 1 : 0,
      role: 'idle',
      scratchToken: 0,
      rampStartCtx: 0,
      rampEndCtx: 0,
      rampRate: 1,
      rateSegments: [],
    };
  }

  private getActiveDeck(): ActiveDeckState {
    return this.activeDeckId === 'A' ? this.deckA! : this.deckB!;
  }

  private getOtherDeck(): ActiveDeckState {
    return this.activeDeckId === 'A' ? this.deckB! : this.deckA!;
  }

  private getDeckPosition(deck: ActiveDeckState | null): number {
    if (!deck || !deck.buffer) return 0;
    if (!deck.isPlaying || !this.ctx) return Math.min(deck.buffer.duration, deck.startOffset);
    const elapsed = this.playedSeconds(deck, this.ctx.currentTime);
    const raw = deck.startOffset + elapsed;
    if (deck.isLooping && deck.track) {
      const barSec = (60 / deck.track.bpm) * 4;
      const loopLen = deck.loopBars * barSec;
      return wrapLoopPosition(raw, deck.loopStartSec, loopLen);
    }
    return Math.min(deck.buffer.duration, Math.max(0, raw));
  }

  private playedSeconds(deck: ActiveDeckState, now: number): number {
    const t = Math.max(0, now - deck.startedAtCtx);
    if (deck.rateSegments.length) {
      return integrateRateSegments(deck.playbackRate, deck.startedAtCtx, deck.rateSegments, now);
    }
    const a = Math.max(0, deck.rampStartCtx - deck.startedAtCtx);
    const b = Math.max(a, deck.rampEndCtx - deck.startedAtCtx);
    const r0 = deck.playbackRate;
    const r1 = deck.rampRate;
    if (b <= a || t <= a) return t * r0;
    const x = Math.min(t, b) - a;
    const inRamp = r0 * x + ((r1 - r0) * x * x) / (2 * (b - a));
    return r0 * a + inRamp + Math.max(0, t - b) * r1;
  }

  private rateAt(deck: ActiveDeckState, now: number): number {
    if (deck.rateSegments.length) {
      return rateAtSegments(deck.playbackRate, deck.rateSegments, now);
    }
    if (deck.rampEndCtx <= deck.rampStartCtx || now <= deck.rampStartCtx) return deck.playbackRate;
    const x = Math.min(1, (now - deck.rampStartCtx) / (deck.rampEndCtx - deck.rampStartCtx));
    return deck.playbackRate + (deck.rampRate - deck.playbackRate) * x;
  }

  private resetDeckProcessing(deck: ActiveDeckState, targetGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    deck.nodes.vocal.gain.cancelScheduledValues(now);
    deck.nodes.vocal.gain.setValueAtTime(1, now);
    deck.nodes.low.gain.cancelScheduledValues(now);
    deck.nodes.low.gain.setValueAtTime(0, now);
    deck.nodes.crossover.frequency.cancelScheduledValues(now);
    deck.nodes.crossover.frequency.setValueAtTime(BASS_HZ, now);
    deck.nodes.bassLp.frequency.cancelScheduledValues(now);
    deck.nodes.bassLp.frequency.setValueAtTime(BASS_HZ, now);
    deck.nodes.bass.gain.cancelScheduledValues(now);
    deck.nodes.bass.gain.setValueAtTime(1, now);
    deck.nodes.mid.gain.cancelScheduledValues(now);
    deck.nodes.high.gain.cancelScheduledValues(now);
    deck.nodes.sourceGain.gain.cancelScheduledValues(now);
    deck.nodes.sourceGain.gain.setValueAtTime(1, now);
    deck.nodes.filter.type = 'allpass';
    deck.nodes.filter.frequency.cancelScheduledValues(now);
    deck.nodes.filter.Q.value = 0.9;
    for (const path of [deck.nodes.filterDryGain, deck.nodes.filterHighpassGain, deck.nodes.filterLowpassGain]) {
      path.gain.cancelScheduledValues(now);
    }
    deck.nodes.filterDryGain.gain.setValueAtTime(1, now);
    deck.nodes.filterHighpassGain.gain.setValueAtTime(0, now);
    deck.nodes.filterLowpassGain.gain.setValueAtTime(0, now);
    deck.nodes.filterHighpass.frequency.cancelScheduledValues(now);
    deck.nodes.filterLowpass.frequency.cancelScheduledValues(now);
    deck.nodes.bass.gain.setValueAtTime(1, now);
    deck.nodes.body.frequency.cancelScheduledValues(now);
    deck.nodes.body2.frequency.cancelScheduledValues(now);
    deck.nodes.body.frequency.setValueAtTime(BASS_HZ, now);
    deck.nodes.body2.frequency.setValueAtTime(BASS_HZ, now);
    deck.nodes.mid.gain.setValueAtTime(0, now);
    deck.nodes.high.gain.setValueAtTime(0, now);
    deck.nodes.delaySend.gain.cancelScheduledValues(now);
    deck.nodes.delaySend.gain.setValueAtTime(0, now);
    deck.nodes.reverbSend.gain.cancelScheduledValues(now);
    deck.nodes.reverbSend.gain.setValueAtTime(0, now);
    deck.nodes.gain.gain.cancelScheduledValues(now);
    deck.nodes.gain.gain.setValueAtTime(targetGain, now);
    deck.gainValue = targetGain;
    for (const source of [deck.source, deck.bassSource]) {
      if (source) {
        source.playbackRate.cancelScheduledValues(now);
        source.playbackRate.setValueAtTime(1, now);
      }
    }
    deck.playbackRate = 1;
    deck.rampEndCtx = 0;
    deck.rampStartCtx = 0;
    deck.rateSegments = [];
  }

  private stopDeckSource(deck: ActiveDeckState): void {
    if (deck.source) {
      const source = deck.source;
      source.onended = null;
      try {
        source.stop();
      } catch {
        // already stopped
      }
      try {
        source.disconnect();
      } catch {
        // context may already be closed
      }
      deck.source = null;
    }
    if (deck.bassSource) {
      const source = deck.bassSource;
      source.onended = null;
      try {
        source.stop();
      } catch {
        // already stopped
      }
      try {
        source.disconnect();
      } catch {
        // context may already be closed
      }
      deck.bassSource = null;
    }
    deck.isPlaying = false;
  }

  private clearScheduledTimers(): void {
    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
    this.pendingTimers.forEach((id) => window.clearTimeout(id));
    this.pendingTimers = [];
    if (this.chopperActive && this.ctx && this.ctx.state !== 'closed') {
      const deck = this.chopperDeckId === 'A' ? this.deckA : this.chopperDeckId === 'B' ? this.deckB : null;
      if (deck) {
        const now = this.ctx.currentTime;
        deck.nodes.gain.gain.cancelScheduledValues(now);
        deck.nodes.gain.gain.setValueAtTime(this.chopperLevel, now);
      }
    }
    this.chopperToken++;
    this.livePadToken++;
    this.chopperActive = false;
    this.chopperDeckId = null;
    this.activePad = null;
  }

  private setBanner(text: string, durationMs = 3400): void {
    this.lastMoveBanner = text;
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.lastMoveBanner = null;
      this.emitSnapshot(true);
    }, durationMs);
    this.emitSnapshot(true);
  }

  private cacheBuffer(trackId: string, buffer: AudioBuffer): void {
    this.bufferCache.delete(trackId);
    this.bufferCache.set(trackId, buffer);
    const inUse = new Set([this.deckA?.track?.id, this.deckB?.track?.id, trackId]);
    for (const id of [...this.bufferCache.keys()]) {
      if (this.bufferCache.size <= MAX_CACHED_SONGS) break;
      if (!inUse.has(id)) this.bufferCache.delete(id);
    }
  }

  /** Adds beat, bar and level measurements to songs that do not have them yet */
  private async analyzeIfNeeded(track: Track, buffer: AudioBuffer, contextGeneration?: number): Promise<void> {
    if (track.analysisVersion === ANALYSIS_VERSION) return;
    const a = await measureSong(buffer);
    if (contextGeneration !== undefined && contextGeneration !== this.contextGeneration) return;
    const patch: Partial<Track> =
      track.source === 'demo'
        ? {
            // Demo songs have exact tempo and cue points already
            analysisVersion: ANALYSIS_VERSION,
            gridOffsetSec: 0,
            phraseBar: 0,
            barEnergy: a.barEnergy,
            barBass: a.barBass,
            barVocal: a.barVocal,
            gainTrim: a.gainTrim,
            hasDrop: true,
          }
        : a;
    Object.assign(track, patch);
    this.callbacks.onTrackAnalyzed(track.id, patch);
  }

  public ensureBuffer(track: Track): Promise<AudioBuffer | null> {
    const pending = this.bufferLoads.get(track.id);
    if (pending) return pending;
    const task = this.loadBuffer(track);
    this.bufferLoads.set(track.id, task);
    void task.finally(() => {
      if (this.bufferLoads.get(track.id) === task) this.bufferLoads.delete(track.id);
    }).catch(() => undefined);
    return task;
  }

  private async loadBuffer(track: Track): Promise<AudioBuffer | null> {
    let contextGeneration = this.contextGeneration;
    try {
      const ctx = this.ensureContext();
      contextGeneration = this.contextGeneration;
      const cached = this.bufferCache.get(track.id);
      if (cached) {
        await this.analyzeIfNeeded(track, cached, contextGeneration).catch(() => undefined);
        return contextGeneration === this.contextGeneration ? cached : null;
      }

      if (track.source === 'demo' && track.demoKey) {
        this.loadingLabel = `Synthesizing ${track.title}…`;
        this.emitSnapshot(true);
        await new Promise((r) => setTimeout(r, 12));
        if (contextGeneration !== this.contextGeneration) return null;
        const rendered = renderDemoTrack(ctx, track.demoKey);
        if (contextGeneration !== this.contextGeneration) return null;
        this.cacheBuffer(track.id, rendered.buffer);
        await this.analyzeIfNeeded(track, rendered.buffer, contextGeneration).catch(() => undefined);
        if (contextGeneration !== this.contextGeneration) return null;
        this.callbacks.onTrackWaveformReady(track.id, rendered.peaks, rendered.duration);
        this.loadingLabel = null;
        return rendered.buffer;
      }

      const stored = await loadAudioBlob(track.id);
      if (contextGeneration !== this.contextGeneration || !stored) return null;
      this.loadingLabel = `Decoding ${track.title}…`;
      this.emitSnapshot(true);
      const decoded = await ctx.decodeAudioData(stored);
      if (contextGeneration !== this.contextGeneration) return null;
      this.cacheBuffer(track.id, decoded);
      // a song that cannot be measured can still be played
      await this.analyzeIfNeeded(track, decoded, contextGeneration).catch(() => undefined);
      if (contextGeneration !== this.contextGeneration) return null;
      this.loadingLabel = null;
      return decoded;
    } catch {
      if (contextGeneration === this.contextGeneration) this.loadingLabel = null;
      return null;
    }
  }

  /** Measures one song in the background without keeping it in memory */
  public async analyzeTrack(track: Track): Promise<string | null> {
    if (track.analysisVersion === ANALYSIS_VERSION) return null;
    const analysisGeneration = this.contextGeneration;
    try {
      // an offline context decodes without starting the phone's audio
      const offline = new OfflineAudioContext(2, 1, 44100) as unknown as AudioContext;
      let buffer = this.bufferCache.get(track.id);
      if (!buffer && track.source === 'demo' && track.demoKey) {
        const rendered = renderDemoTrack(offline, track.demoKey);
        buffer = rendered.buffer;
        if (analysisGeneration !== this.contextGeneration) return null;
        this.callbacks.onTrackWaveformReady(track.id, rendered.peaks, rendered.duration);
      }
      if (!buffer) {
        const stored = await loadAudioBlob(track.id);
        if (!stored) return 'the saved file is missing, so add it again';
        buffer = await decodeSong(offline, stored);
      }
      if (analysisGeneration !== this.contextGeneration) return null;
      await this.analyzeIfNeeded(track, buffer, analysisGeneration);
      return null;
    } catch (error) {
      return error instanceof Error && error.message ? error.message : 'the file could not be read';
    }
  }

  public async importLocalFiles(files: FileList | File[]): Promise<{
    tracks: Track[];
    failed: string[];
  }> {
    const ctx = this.ensureContext();
    const importGeneration = this.contextGeneration;
    const isImportContextCurrent = () => importGeneration === this.contextGeneration && this.ctx === ctx && ctx.state !== 'closed';
    const list = Array.from(files);
    const created: Track[] = [];
    const failed: string[] = [];

    for (const file of list) {
      // Do not start another decode on a context disposed while the previous
      // file was being read or analysed.
      if (!isImportContextCurrent()) {
        failed.push(file.name);
        continue;
      }
      this.loadingLabel = `Analyzing ${file.name}…`;
      this.emitSnapshot(true);
      await new Promise((r) => setTimeout(r, 30));
      if (!isImportContextCurrent()) {
        failed.push(file.name);
        continue;
      }
      try {
        const rawBuf = await file.arrayBuffer();
        if (!isImportContextCurrent()) {
          failed.push(file.name);
          continue;
        }
        const copyForDb = rawBuf.slice(0);
        const decoded = await decodeSong(ctx, rawBuf);
        const analysis = await measureSong(decoded);
        if (!isImportContextCurrent()) {
          failed.push(file.name);
          continue;
        }
        const trackId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/_+/g, ' ').trim();
        const parts = cleanName.split(' - ');
        const artist = parts.length > 1 ? parts[0].trim() : 'Local Library';
        const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : cleanName;

        const track: Track = {
          ...analysis,
          id: trackId,
          title: title || 'Untitled Track',
          artist,
          genre: 'Local File',
          source: 'local',
          createdAt: Date.now(),
        };

        await saveAudioBlob(trackId, copyForDb, file.type || 'audio/mpeg');
        // Persistence may finish after disposal. Do not publish the imported
        // track or retain an orphaned blob when its originating engine is stale.
        if (!isImportContextCurrent()) {
          await deleteAudioBlob(trackId);
          failed.push(file.name);
          continue;
        }
        this.cacheBuffer(trackId, decoded);
        created.push(track);
      } catch {
        failed.push(file.name);
      }
    }

    if (importGeneration === this.contextGeneration && this.ctx === ctx) {
      this.loadingLabel = null;
      this.emitSnapshot(true);
    }
    return { tracks: created, failed };
  }

  /** Makes the pitch-corrected copy ahead of time. Without it the mix still plays, only off key. Only mixes where
   * both songs are heard change the speed, so every one of those gets the copy. */
  private prepareKeyLock(active: ActiveDeckState, track: Track, plan: TransitionPlan, buffer: AudioBuffer): void {
    const rate = plan.syncRate;
    // under about a third of a semitone nobody hears it, so the song is left untouched
    if (Math.abs(12 * Math.log2(rate || 1)) < 0.3) return;
    const key = `${track.id} ${rate.toFixed(3)} ${plan.mixInSec.toFixed(1)} ${plan.bars}`;
    if (this.keyLocked?.key === key) return;
    const job = { key, rate, buffer: null as AudioBuffer | null };
    this.keyLocked = job;
    keyLockedCopy(this.ensureContext(), buffer, {
      entrySec: plan.mixInSec,
      rate,
      holdSec: (plan.bars * 240) / (active.track?.bpm ?? track.bpm) + 0.1,
      glideSec: (8 * 240) / track.bpm,
    }).then(
      (copy) => {
        if (this.keyLocked === job) job.buffer = copy;
      },
      (err) => {
        if (this.keyLocked === job) this.keyLocked = null;
        console.warn('Key lock unavailable', err);
      }
    );
  }

  public removeTrackCache(trackId: string): void {
    this.bufferCache.delete(trackId);
  }

  private startDeckPlayback(
    deck: ActiveDeckState,
    buffer: AudioBuffer,
    track: Track,
    offsetSec: number,
    rate = 1,
    loop = false,
    loopBars = 4,
    whenCtx?: number,
    loopStartSec?: number
  ): void {
    const ctx = this.ensureContext();
    this.stopDeckSource(deck);

    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.1, offsetSec));
    const startAt = whenCtx !== undefined ? Math.max(ctx.currentTime, whenCtx) : ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, startAt);
    let actualLoopBars = loopBars;
    let actualLoopStart = safeOffset;
    let actualLoopEnd = safeOffset;
    if (loop) {
      const barSec = (60 / track.bpm) * 4;
      actualLoopStart = Math.max(0, Math.min(buffer.duration - 0.1, loopStartSec ?? safeOffset));
      actualLoopEnd = Math.min(buffer.duration, actualLoopStart + barSec * loopBars);
      src.loop = true;
      src.loopStart = actualLoopStart;
      src.loopEnd = actualLoopEnd;
      actualLoopBars = Math.max(0.001, (actualLoopEnd - actualLoopStart) / barSec);
    }
    // One playhead. The filters, not a second copy of the file, split the bass.
    src.connect(deck.nodes.sourceGain);
    src.onended = () => {
      try {
        src.disconnect();
      } catch {
        // The context may already have been closed.
      }
      // A replaced/stopped source must not clear the newer deck source.
      if (deck.source === src) {
        deck.source = null;
        deck.isPlaying = false;
        if (deck === this.getActiveDeck()) {
          this.isPlaying = false;
          this.emitSnapshot(true);
        }
      }
    };
    src.start(startAt, safeOffset);

    deck.source = src;
    deck.bassSource = null;
    deck.buffer = buffer;
    deck.track = track;
    deck.startedAtCtx = startAt;
    deck.startOffset = safeOffset;
    deck.playbackRate = rate;
    deck.rampStartCtx = 0;
    deck.rampEndCtx = 0;
    deck.rateSegments = [];
    deck.isPlaying = true;
    deck.isLooping = loop;
    deck.loopBars = actualLoopBars;
    deck.loopStartSec = actualLoopStart;
    deck.loopEndSec = actualLoopEnd;
  }

  private startLoopTicker(): void {
    if (this.rafId !== null) return;
    // setInterval keeps firing (more slowly) when the app is in the background
    this.rafId = window.setInterval(() => {
      if (this.ctx?.state === 'closed') {
        this.ensureContext();
        this.emitSnapshot(true);
        return;
      }
      if (this.ctx?.state === 'running') this.recorder?.sample();
      this.checkAutoTransition();
      this.emitSnapshot(false);
    }, 60);
    void this.requestWakeLock();
  }

  private stopLoopTicker(): void {
    if (this.rafId !== null) {
      window.clearInterval(this.rafId);
      this.rafId = null;
    }
    // Invalidate any wake-lock request still awaiting the browser.
    this.wakeLockRequestId++;
    if (this.wakeLock) void this.wakeLock.release().catch(() => undefined);
    this.wakeLock = null;
  }

  private async requestWakeLock(): Promise<void> {
    const requestId = ++this.wakeLockRequestId;
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        audioSession?: { type: string };
      };
      if (nav.audioSession) nav.audioSession.type = 'playback'; // iPhone: play with the silent switch on
      const lock = (await nav.wakeLock?.request('screen')) ?? null;
      // A pause/dispose or a newer playback session may have happened while
      // the permission prompt/browser request was pending.
      if (requestId !== this.wakeLockRequestId || this.rafId === null) {
        if (lock) await lock.release().catch(() => undefined);
        return;
      }
      this.wakeLock = lock;
    } catch {
      // not supported or refused; playback still works
    }
  }

  /** Cancels a mix in progress and leaves only the current song */
  private abortTransition(): void {
    this.recorder?.cancel();
    this.generation++;
    this.preparing = false;
    this.stopLoopSources();
    this.clearScheduledTimers();
    this.stopTransientSources();
    if (!this.deckA || !this.deckB) return;
    // A loop handoff may have ducked the active source. On cancellation,
    // stop its scheduled automation and restore the original playhead path.
    if (this.ctx) {
      const now = this.ctx.currentTime;
      const active = this.getActiveDeck();
      active.nodes.sourceGain.gain.cancelScheduledValues(now);
      active.nodes.sourceGain.gain.setValueAtTime(1, now);
    }
    const other = this.getOtherDeck();
    this.stopDeckSource(other);
    this.resetDeckProcessing(other, 0);
    other.role = 'idle';
    const active = this.getActiveDeck();
    this.resetDeckProcessing(active, active.track ? this.levelOf(active.track) : active.gainValue);
    this.isTransitioning = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
  }

  private stopLoopSources(): void {
    for (const src of this.loopSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      try {
        src.disconnect();
      } catch {
        // context may already be closed
      }
    }
    this.loopSources = [];
  }

  private restartActive(sec: number, loop = false, loopBars = 4): void {
    const active = this.getActiveDeck();
    if (!active.track || !active.buffer || !this.ctx) return;
    this.abortTransition();
    this.resetDeckProcessing(active, this.levelOf(active.track));
    active.role = 'playing';
    this.startDeckPlayback(active, active.buffer, active.track, sec, 1, loop, loopBars);
  }

  public async playTrack(track: Track, startSec = 0): Promise<void> {
    this.initializing = true;
    this.emitSnapshot(true);
    this.ensureContext();
    this.abortTransition();
    const generation = this.generation;

    const buf = await this.ensureBuffer(track);
    if (generation !== this.generation) return;
    this.initializing = false;
    if (!buf) {
      this.setBanner(`Could not load audio for ${track.title}`);
      this.emitSnapshot(true);
      return;
    }

    const active = this.getActiveDeck();
    const other = this.getOtherDeck();
    this.stopDeckSource(other);
    this.resetDeckProcessing(other, 0);
    other.role = 'idle';

    this.levels.delete(track.id);
    this.resetDeckProcessing(active, this.levelOf(track));
    active.role = 'playing';
    this.startDeckPlayback(active, buf, track, startSec, 1, false);
    active.heardFromSec = startSec;
    this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
    this.isPlaying = true;
    this.isTransitioning = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;

    // Pre-warm next track waveform & buffer silently
    const nextInfo = this.callbacks.getNextTransitionPlan(track);
    if (nextInfo) {
      window.setTimeout(() => {
        // A pre-warm scheduled by a previous engine generation must not restart
        // buffer work after dispose/reinitialization.
        if (generation !== this.generation || !this.deckA || !this.deckB) return;
        if (this.getActiveDeck().track?.id === track.id) void this.ensureBuffer(nextInfo.nextTrack);
      }, 600);
    }

    this.startLoopTicker();
    this.emitSnapshot(true);
  }

  public pause(): void {
    if (this.ctx?.state === 'closed') {
      this.ensureContext();
      this.emitSnapshot(true);
      return;
    }
    if (!this.deckA || !this.deckB) return;
    const active = this.getActiveDeck();
    if (active.isPlaying) {
      active.startOffset = this.getDeckPosition(active);
      this.stopDeckSource(active);
    }
    this.abortTransition();
    this.isPlaying = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
    this.stopLoopTicker();
    this.emitSnapshot(true);
  }

  public async togglePlay(fallbackTrack: Track | null): Promise<void> {
    if (this.ctx?.state === 'closed') this.ensureContext();
    if (this.isPlaying) {
      this.pause();
      return;
    }
    const ctx = this.ensureContext();
    const active = this.getActiveDeck();
    if (active?.track && active.buffer) {
      const resumeRate = active.playbackRate > 0 ? active.playbackRate : 1;
      const resumeLoop = active.isLooping;
      const resumeLoopBars = active.loopBars;
      this.resetDeckProcessing(active, this.levelOf(active.track));
      active.role = 'playing';
      this.startDeckPlayback(active, active.buffer, active.track, active.startOffset, resumeRate, resumeLoop, resumeLoopBars, undefined, active.loopStartSec);
      this.isPlaying = true;
      this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
      void ctx.resume();
      this.startLoopTicker();
      this.emitSnapshot(true);
      return;
    }
    if (fallbackTrack) {
      await this.playTrack(fallbackTrack, fallbackTrack.cueInSec);
    }
  }

  public seekActiveDeck(sec: number): void {
    if (this.ctx?.state === 'closed') this.ensureContext();
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer) return;
    const clamped = Math.max(0, Math.min(active.buffer.duration - 0.5, sec));
    if (this.isPlaying) {
      this.restartActive(clamped);
    } else {
      active.startOffset = clamped;
    }
    this.emitSnapshot(true);
  }

  public skipToDrop(): void {
    if (this.isTransitioning) return;
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer) return;
    this.seekActiveDeck(Math.max(0, active.track.dropSec - 0.05));
    this.triggerSubBoom(0.55);
    this.setBanner('Jumped straight to drop');
  }

  public toggleLoop(bars = 4): void {
    if (this.isTransitioning) return;
    if (this.ctx?.state === 'closed') this.ensureContext();
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer || !this.isPlaying) return;
    const pos = this.getDeckPosition(active);
    if (active.isLooping && active.loopBars === bars) {
      this.restartActive(pos);
      this.activePad = null;
      this.setBanner('Loop released');
    } else {
      this.restartActive(pos, true, bars);
      this.activePad = `loop-${bars}`;
      this.setBanner(`Locked ${bars}-bar groove loop`);
    }
    this.emitSnapshot(true);
  }

  public setCrossfader(val: number): void {
    // Transition automation owns both deck gains until the handoff completes.
    // Reject the control before changing state so the UI cannot show an unapplied value.
    if (this.isTransitioning) return;
    this.crossfader = Math.max(-1, Math.min(1, val));
    if (this.ctx?.state === 'closed') this.ensureContext();
    if (!this.ctx || !this.deckA || !this.deckB) return;
    const angle = ((this.crossfader + 1) / 2) * (Math.PI / 2);
    const gA = Math.cos(angle);
    const gB = Math.sin(angle);
    const now = this.ctx.currentTime;
    this.deckA.nodes.gain.gain.setTargetAtTime(gA, now, 0.02);
    this.deckB.nodes.gain.gain.setTargetAtTime(gB, now, 0.02);
    this.deckA.gainValue = gA;
    this.deckB.gainValue = gB;
    this.emitSnapshot(false);
  }

  public setLiveFilter(val: number): void {
    if (this.ctx?.state === 'closed') this.ensureContext();
    this.filterValue = Math.max(-1, Math.min(1, val));
    if (
      !this.ctx ||
      !this.liveFilterDry ||
      !this.liveFilterLowpass ||
      !this.liveFilterHighpass ||
      !this.liveFilterDryGain ||
      !this.liveFilterLowpassGain ||
      !this.liveFilterHighpassGain
    ) return;
    const now = this.ctx.currentTime;
    const crossfade = (gain: GainNode, target: number) => {
      gain.gain.cancelAndHoldAtTime(now);
      gain.gain.linearRampToValueAtTime(target, now + 0.02);
    };
    if (Math.abs(this.filterValue) < 0.05) {
      this.liveFilterDry.frequency.setTargetAtTime(1000, now, 0.03);
      this.liveFilterDry.Q.setTargetAtTime(0.7, now, 0.03);
      crossfade(this.liveFilterDryGain, 1);
      crossfade(this.liveFilterLowpassGain, 0);
      crossfade(this.liveFilterHighpassGain, 0);
    } else if (this.filterValue < 0) {
      // Low-pass darkening (left); fixed topology, scheduled gain handoff.
      const norm = Math.abs(this.filterValue);
      const freq = 220 + Math.pow(1 - norm, 2.4) * 14000;
      this.liveFilterLowpass.frequency.setTargetAtTime(freq, now, 0.03);
      this.liveFilterLowpass.Q.setTargetAtTime(1.6 + norm * 3.5, now, 0.03);
      crossfade(this.liveFilterDryGain, 0);
      crossfade(this.liveFilterLowpassGain, 1);
      crossfade(this.liveFilterHighpassGain, 0);
    } else {
      // High-pass tension build (right); fixed topology, scheduled gain handoff.
      const norm = this.filterValue;
      const freq = 90 + Math.pow(norm, 2.2) * 5200;
      this.liveFilterHighpass.frequency.setTargetAtTime(freq, now, 0.03);
      this.liveFilterHighpass.Q.setTargetAtTime(1.6 + norm * 4.2, now, 0.03);
      crossfade(this.liveFilterDryGain, 0);
      crossfade(this.liveFilterLowpassGain, 0);
      crossfade(this.liveFilterHighpassGain, 1);
    }
    this.emitSnapshot(false);
  }

  // ---------- PROCEDURAL FX SYNTHESIZERS ----------

  private disconnectOnEnded(source: AudioScheduledSourceNode, nodes: AudioNode[] = []): void {
    this.transientSources.add(source);
    source.onended = () => {
      this.transientSources.delete(source);
      try {
        source.disconnect();
      } catch {
        // source may already be disconnected during context teardown
      }
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // node may already be disconnected during context teardown
        }
      }
    };
  }

  /** Stop every tracked one-shot, including FX scheduled to start in the future. */
  private stopTransientSources(): void {
    for (const source of this.transientSources) {
      try {
        source.stop();
      } catch {
        // A one-shot may already have ended or its context may be closing.
      }
      try {
        source.disconnect();
      } catch {
        // The source may already be disconnected.
      }
    }
    this.transientSources.clear();
  }

  private triggerSubBoom(volume = 0.65, whenOffset = 0): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + whenOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.85);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume * 0.65, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    osc.connect(g);
    g.connect(this.liveFilter);
    this.disconnectOnEnded(osc, [g]);
    osc.start(now);
    osc.stop(now + 1.1);
  }

  private triggerNoiseRiser(durSec: number, volume = 0.28, lead = 0): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const len = Math.max(1024, Math.floor(ctx.sampleRate * durSec));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = this.nextNoiseSample();

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const now = ctx.currentTime + lead;
    bp.frequency.setValueAtTime(240, now);
    bp.frequency.exponentialRampToValueAtTime(5200, now + durSec);
    bp.Q.value = 1.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.005, now);
    g.gain.exponentialRampToValueAtTime(volume, now + Math.max(0.08, durSec - 0.04));
    g.gain.linearRampToValueAtTime(0.0001, now + durSec);

    src.connect(bp);
    bp.connect(g);
    // This is a shared transition riser, not a deck-owned source. Keep it
    // on the master FX path; deck-owned scratch/backspin sources use deck gain.
    g.connect(this.liveFilter);
    this.disconnectOnEnded(src, [bp, g]);
    src.start(now);
    src.stop(now + durSec + 0.05);
  }

  private triggerReverseSwell(durSec: number, volume = 0.32, lead = 0): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const len = Math.max(1024, Math.floor(ctx.sampleRate * durSec));
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const p = i / len;
        d[i] = this.nextNoiseSample() * Math.pow(p, 2.8);
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const g = ctx.createGain();
    const now = ctx.currentTime + lead;
    g.gain.setValueAtTime(volume, now);
    g.gain.setValueAtTime(0.0001, now + durSec);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.liveFilter);
    this.disconnectOnEnded(src, [hp, g]);
    src.start(now);
    src.stop(now + durSec + 0.04);
  }

  private triggerSnareRoll(bpm: number, durSec: number, volume = 0.34, lead = 0): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const beatSec = 60 / bpm;
    const noiseLen = Math.floor(ctx.sampleRate * 0.09);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) d[i] = this.nextNoiseSample() * Math.exp(-i / (ctx.sampleRate * 0.032));

    const now = ctx.currentTime + lead;
    let cursor = 0;
    while (cursor < durSec - 0.05) {
      const progress = cursor / durSec;
      const step = progress < 0.45 ? beatSec / 2 : progress < 0.78 ? beatSec / 4 : beatSec / 8;
      const t = now + cursor;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100 + progress * 1400;
      const g = ctx.createGain();
      g.gain.setValueAtTime((0.14 + progress * 0.24) * volume * 2.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.liveFilter);
      this.disconnectOnEnded(src, [hp, g]);
      src.start(t);
      src.stop(t + 0.09);
      cursor += Math.max(0.05, step);
    }
  }

  private fireScratchPattern(
    buffer: AudioBuffer,
    startSec: number,
    bpm: number,
    pattern: ScratchPattern,
    durationSec: number,
    lead = 0,
    volumeScale = 1
  ): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const cue = transientAt(buffer, startSec);
    const sliceDur = 0.085;
    const fwd = createForwardSlice(ctx, buffer, cue, sliceDur);
    const rev = createReversedSlice(ctx, buffer, cue, sliceDur);
    const beat = 60 / bpm;

    const scheduleStroke = (offset: number, dur: number, isReverse: boolean, rate: number, gainPeak: number, clicks = 1) => {
      const t = ctx.currentTime + lead + offset;
      const src = ctx.createBufferSource();
      src.buffer = isReverse ? rev : fwd;
      src.playbackRate.setValueAtTime(rate * 0.85, t);
      src.playbackRate.exponentialRampToValueAtTime(rate * 1.35, t + dur * 0.55);
      src.playbackRate.exponentialRampToValueAtTime(rate * 0.72, t + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      for (let c = 0; c < clicks; c++) {
        const sub = dur / clicks;
        const ct = t + c * sub;
        g.gain.setValueAtTime(0.001, ct);
        const scaledPeak = gainPeak * volumeScale;
        g.gain.linearRampToValueAtTime(scaledPeak, ct + Math.min(0.006, sub * 0.15));
        g.gain.setValueAtTime(scaledPeak, ct + sub * 0.68);
        g.gain.linearRampToValueAtTime(0.001, ct + sub * 0.94);
      }

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;

      src.connect(hp);
      hp.connect(g);
      g.connect(this.liveFilter!);
      this.disconnectOnEnded(src, [hp, g]);
      src.start(t);
      src.stop(t + dur + 0.02);
    };

    const steps = pattern === 'crab' ? 8 : pattern === 'flare' ? 6 : pattern === 'stab' ? 4 : 6;
    let cursor = 0;
    for (let i = 0; i < steps && cursor < durationSec; i++) {
      if (pattern === 'baby') {
        const d = Math.min(beat * 0.5, durationSec - cursor);
        scheduleStroke(cursor, d, i % 2 === 1, 1.15, 0.88, 1);
        cursor += d;
      } else if (pattern === 'chirp') {
        const d = Math.min(beat * 0.35, durationSec - cursor);
        scheduleStroke(cursor, d, i % 2 === 1, 1.32, 0.92, 1);
        cursor += d * 1.18;
      } else if (pattern === 'flare') {
        const d = Math.min(beat * 0.42, durationSec - cursor);
        scheduleStroke(cursor, d, i % 2 === 1, 1.25, 0.95, 2);
        cursor += d * 1.05;
      } else if (pattern === 'crab') {
        const d = Math.min(beat * 0.45, durationSec - cursor);
        scheduleStroke(cursor, d, i % 2 === 1, 1.4, 0.95, 4);
        cursor += d * 1.1;
      } else {
        // stab
        const d = Math.min(beat * 0.24, durationSec - cursor);
        scheduleStroke(cursor, d, false, 1.28, 0.96, 1);
        cursor += beat * 0.5;
      }
    }
  }

  private fireBackspinBuffer(buffer: AudioBuffer, fromSec: number, durSec: number, deckGain: GainNode, lead = 0): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const rev = createReversedSlice(ctx, buffer, Math.max(0, fromSec - 1.6), Math.min(1.6, fromSec || 1.2));
    const src = ctx.createBufferSource();
    src.buffer = rev;
    src.loop = true;

    const now = ctx.currentTime + lead;
    src.playbackRate.setValueAtTime(1.1, now);
    src.playbackRate.exponentialRampToValueAtTime(4.8, now + durSec * 0.7);
    src.playbackRate.exponentialRampToValueAtTime(1.4, now + durSec);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750, now);
    bp.frequency.exponentialRampToValueAtTime(3400, now + durSec);
    bp.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.85, now);
    g.gain.exponentialRampToValueAtTime(0.01, now + durSec);

    src.connect(bp);
    bp.connect(g);
    g.connect(deckGain);
    this.disconnectOnEnded(src, [bp, g]);
    src.start(now);
    src.stop(now + durSec + 0.05);
  }

  // ---------- LIVE SEMI-AUTO FX PADS ----------

  public async triggerLiveFxPad(pad: 'echo_freeze' | 'fakeout_cut' | 'slip_roll' | 'stab' | 'chopper' | 'vinyl_brake_hold'): Promise<void> {
    if (this.ctx?.state === 'closed') {
      this.ensureContext();
      return;
    }
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer || !this.ctx || !this.isPlaying || this.isTransitioning) return;
    const level = this.levelOf(active.track);
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const beat = 60 / active.track.bpm;
    this.pendingTimers.forEach((id) => window.clearTimeout(id));
    this.pendingTimers = [];
    const padToken = ++this.livePadToken;

    // Each live pad takes clean ownership of the deck gain and delay send.
    active.nodes.gain.gain.cancelAndHoldAtTime(now);
    active.nodes.gain.gain.setValueAtTime(level, now);
    if (pad !== 'echo_freeze') {
      active.nodes.delaySend.gain.cancelAndHoldAtTime(now);
      active.nodes.delaySend.gain.setValueAtTime(0.0001, now);
    }
    if (pad !== 'vinyl_brake_hold' && active.source && (active.rateSegments.length || active.rampEndCtx > active.rampStartCtx)) {
      const position = this.getDeckPosition(active);
      const rate = this.rateAt(active, now);
      const restoreEnd = now + 0.08;
      active.startOffset = position;
      active.startedAtCtx = now;
      active.playbackRate = 1;
      active.rampStartCtx = now;
      active.rampEndCtx = restoreEnd;
      active.rampRate = 1;
      active.rateSegments = [{ startCtx: now, endCtx: restoreEnd, from: rate, to: 1, curve: 'linear' }];
      for (const source of [active.source, active.bassSource]) {
        if (source) {
          source.playbackRate.cancelScheduledValues(now);
          source.playbackRate.setValueAtTime(rate, now);
          source.playbackRate.linearRampToValueAtTime(1, restoreEnd);
        }
      }
    }

    // A different live pad takes ownership of the deck gain automation.
    if (this.chopperActive && pad !== 'chopper') {
      const chopperDeck = this.chopperDeckId === 'A' ? this.deckA : this.chopperDeckId === 'B' ? this.deckB : null;
      if (chopperDeck) {
        chopperDeck.nodes.gain.gain.cancelScheduledValues(now);
        chopperDeck.nodes.gain.gain.setValueAtTime(this.chopperLevel, now);
      }
      this.chopperToken++;
      this.chopperActive = false;
      this.chopperDeckId = null;
      this.activePad = null;
    }

    if (pad === 'echo_freeze') {
      this.activePad = 'echo_freeze';
      this.delayNode!.delayTime.setValueAtTime(beat * 0.75, now);
      this.delayFeedback!.gain.setValueAtTime(0.72, now);
      active.nodes.delaySend.gain.cancelAndHoldAtTime(now);
      active.nodes.delaySend.gain.setValueAtTime(0.95, now);
      active.nodes.delaySend.gain.exponentialRampToValueAtTime(0.001, now + beat * 4);
      this.setBanner('Echo Freeze active');
      this.pendingTimers.push(
        window.setTimeout(() => {
          if (this.livePadToken !== padToken) return;
          this.activePad = null;
          this.emitSnapshot(true);
        }, beat * 4000)
      );
    } else if (pad === 'fakeout_cut') {
      this.activePad = 'fakeout_cut';
      active.nodes.gain.gain.cancelAndHoldAtTime(now);
      active.nodes.gain.gain.setValueAtTime(level, now);
      active.nodes.gain.gain.linearRampToValueAtTime(0.001, now + 0.005);
      active.nodes.gain.gain.setValueAtTime(0.001, now + beat * 1.25);
      active.nodes.gain.gain.linearRampToValueAtTime(level, now + beat * 1.3);
      this.triggerSubBoom(0.85, beat * 1.25);
      this.setBanner('Fake-Out blackout → slam!');
      this.pendingTimers.push(
        window.setTimeout(() => {
          if (this.livePadToken !== padToken) return;
          this.activePad = null;
          this.emitSnapshot(true);
        }, beat * 1600)
      );
    } else if (pad === 'slip_roll') {
      this.activePad = 'slip_roll';
      const pos = this.getDeckPosition(active);
      const slice = createForwardSlice(ctx, active.buffer, pos, beat * 0.5);
      const dur = beat * 2;
      active.nodes.gain.gain.cancelAndHoldAtTime(now);
      let cursor = 0;
      while (cursor < dur) {
        const div = cursor < dur * 0.4 ? beat / 2 : cursor < dur * 0.75 ? beat / 4 : beat / 8;
        const src = ctx.createBufferSource();
        src.buffer = slice;
        const g = ctx.createGain();
        const sliceStart = now + cursor;
        const sliceDuration = Math.min(div * 0.94, dur - cursor);
        const attack = Math.min(0.004, sliceDuration * 0.2);
        const release = Math.min(0.004, sliceDuration * 0.2);
        const sliceEnd = sliceStart + sliceDuration;
        const sliceLevel = 0.9 * level;
        g.gain.setValueAtTime(0.0001, sliceStart);
        g.gain.linearRampToValueAtTime(sliceLevel, sliceStart + attack);
        g.gain.setValueAtTime(sliceLevel, sliceEnd - release);
        g.gain.linearRampToValueAtTime(0.0001, sliceEnd);
        src.connect(g);
        g.connect(this.liveFilter!);
        this.disconnectOnEnded(src, [g]);
        src.start(sliceStart);
        src.stop(sliceStart + div);
        cursor += div;
      }
      active.nodes.gain.gain.setValueAtTime(level, now);
      active.nodes.gain.gain.linearRampToValueAtTime(0.001, now + 0.005);
      active.nodes.gain.gain.setValueAtTime(0.001, now + dur - 0.005);
      active.nodes.gain.gain.linearRampToValueAtTime(level, now + dur);
      this.setBanner('Slip Roll 1/4 → 1/8 → 1/16');
      this.pendingTimers.push(
        window.setTimeout(() => {
          if (this.livePadToken !== padToken) return;
          this.activePad = null;
          this.emitSnapshot(true);
        }, dur * 1000)
      );
    } else if (pad === 'stab') {
      this.activePad = 'stab';
      this.fireScratchPattern(active.buffer, Math.max(0, active.track.dropSec), active.track.bpm, 'stab', beat * 2, 0, level);
      this.setBanner('Scratch Stab hit');
      this.pendingTimers.push(
        window.setTimeout(() => {
          if (this.livePadToken !== padToken) return;
          this.activePad = null;
          this.emitSnapshot(true);
        }, 480)
      );
    } else if (pad === 'chopper') {
      if (this.chopperActive && this.chopperDeckId === active.id) {
        active.nodes.gain.gain.cancelScheduledValues(now);
        active.nodes.gain.gain.setValueAtTime(this.chopperLevel, now);
        this.chopperToken++;
        this.chopperActive = false;
        this.chopperDeckId = null;
        this.activePad = null;
        this.setBanner('Chopper gate off');
      } else {
        this.chopperActive = true;
        this.chopperDeckId = active.id;
        this.chopperLevel = level;
        const chopperToken = ++this.chopperToken;
        this.activePad = 'chopper';
        const stepSec = beat / 4;
        const steps = 1024; // 64 bars of audio-clocked 1/16 gates
        const start = now + 0.02;
        const gate = active.nodes.gain.gain;
        gate.cancelScheduledValues(now);
        gate.setValueAtTime(level, start);
        let open = true;
        for (let i = 1; i <= steps; i++) {
          open = !open;
          const at = start + i * stepSec;
          const target = open ? level : level * 0.04;
          gate.setValueAtTime(open ? level * 0.04 : level, at);
          gate.linearRampToValueAtTime(target, at + Math.min(0.004, stepSec * 0.15));
        }
        const durationMs = steps * stepSec * 1000;
        const chopperEnd = start + steps * stepSec;
        let timerId = 0;
        const finishChopper = () => {
          this.pendingTimers = this.pendingTimers.filter((id) => id !== timerId);
          if (this.ctx !== ctx || chopperToken !== this.chopperToken || !this.chopperActive || this.chopperDeckId !== active.id) return;
          if (ctx.state === 'closed') {
            this.dispose();
            return;
          }
          const remaining = chopperEnd - ctx.currentTime;
          if (remaining > 0.02) {
            const retryMs = ctx.state === 'running' ? Math.max(20, remaining * 1000 + 20) : 250;
            timerId = window.setTimeout(finishChopper, retryMs);
            this.pendingTimers.push(timerId);
            return;
          }
          this.chopperActive = false;
          this.chopperDeckId = null;
          this.activePad = null;
          this.emitSnapshot(true);
        };
        timerId = window.setTimeout(finishChopper, durationMs + 40);
        this.pendingTimers.push(timerId);
        this.setBanner('Trans Chopper 1/16 engaged');
      }
    } else if (pad === 'vinyl_brake_hold') {
      this.activePad = 'vinyl_brake_hold';
      if (active.source) {
        const position = this.getDeckPosition(active);
        const currentRate = this.rateAt(active, now);
        active.startOffset = position;
        active.startedAtCtx = now;
        active.playbackRate = currentRate;
        active.rampStartCtx = 0;
        active.rampEndCtx = 0;
        active.rampRate = currentRate;
        active.rateSegments = [
          { startCtx: now, endCtx: now + 0.65, from: currentRate, to: 0.08, curve: 'exponential' },
          { startCtx: now + 0.65, endCtx: now + 1.1, from: 0.08, to: 1, curve: 'exponential' },
        ];
        active.source.playbackRate.cancelScheduledValues(now);
        active.source.playbackRate.setValueAtTime(currentRate, now);
        active.source.playbackRate.exponentialRampToValueAtTime(0.08, now + 0.65);
        active.source.playbackRate.exponentialRampToValueAtTime(1, now + 1.1);
        if (active.bassSource) {
          active.bassSource.playbackRate.cancelScheduledValues(now);
          active.bassSource.playbackRate.setValueAtTime(currentRate, now);
          active.bassSource.playbackRate.exponentialRampToValueAtTime(0.08, now + 0.65);
          active.bassSource.playbackRate.exponentialRampToValueAtTime(1, now + 1.1);
        }
      }
      this.setBanner('Turntable brake dip');
      const brakeEnd = now + 1.1;
      let timerId = 0;
      const finishBrake = () => {
        this.pendingTimers = this.pendingTimers.filter((id) => id !== timerId);
        if (this.ctx !== ctx || this.livePadToken !== padToken) return;
        if (ctx.state === 'closed') {
          this.dispose();
          return;
        }
        const remaining = brakeEnd - ctx.currentTime;
        if (remaining > 0.02) {
          const retryMs = ctx.state === 'running' ? Math.max(20, remaining * 1000 + 20) : 250;
          timerId = window.setTimeout(finishBrake, retryMs);
          this.pendingTimers.push(timerId);
          return;
        }
        if (active.source && active.rateSegments.length) {
          const t = ctx.currentTime;
          active.startOffset = this.getDeckPosition(active);
          active.startedAtCtx = t;
          active.playbackRate = 1;
          active.rampStartCtx = 0;
          active.rampEndCtx = 0;
          active.rampRate = 1;
          active.rateSegments = [];
          active.source.playbackRate.cancelScheduledValues(t);
          active.source.playbackRate.setValueAtTime(1, t);
          active.bassSource?.playbackRate.cancelScheduledValues(t);
          active.bassSource?.playbackRate.setValueAtTime(1, t);
        }
        this.activePad = null;
        this.emitSnapshot(true);
      };
      timerId = window.setTimeout(finishBrake, 1150);
      this.pendingTimers.push(timerId);
    }
    this.emitSnapshot(true);
  }

  // ---------- INTERACTIVE THUMB-SCRUB VIRTUAL SCRATCH PLATTER ----------

  public startScrub(): void {
    if (this.isTransitioning) return;
    if (this.ctx?.state === 'closed') {
      this.ensureContext();
      return;
    }
    const active = this.getActiveDeck();
    if (!active?.buffer || !active.track) return;
    const ctx = this.ensureContext();
    const pos = this.getDeckPosition(active);
    this.scrubFwdBuf = createForwardSlice(ctx, active.buffer, pos, 0.65);
    this.scrubRevBuf = createReversedSlice(ctx, active.buffer, pos, 0.65);
    // Softly duck main track while thumb scratches
    if (this.isPlaying) {
      active.nodes.gain.gain.setTargetAtTime(0.18, ctx.currentTime, 0.015);
    }
  }

  public scrubMove(velocity: number): void {
    if (!this.ctx || !this.liveFilter || !this.scrubFwdBuf || !this.scrubRevBuf) return;
    const absV = Math.abs(velocity);
    if (absV < 0.06) return;

    if (this.scrubSource) {
      try {
        this.scrubSource.stop();
      } catch {
        // source may already have ended
      }
    }

    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = velocity >= 0 ? this.scrubFwdBuf : this.scrubRevBuf;
    const rate = Math.min(2.6, Math.max(0.45, absV * 1.4));
    src.playbackRate.value = rate;

    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.95, 0.55 + absV * 0.4), now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200 + absV * 1200;
    bp.Q.value = 0.6;
    this.scrubFilter = bp;

    src.connect(bp);
    bp.connect(g);
    g.connect(this.liveFilter);
    src.onended = () => {
      for (const node of [src, bp, g]) {
        try {
          node.disconnect();
        } catch {
          // context may already be closed
        }
      }
      if (this.scrubSource === src) this.scrubSource = null;
      if (this.scrubGain === g) this.scrubGain = null;
      if (this.scrubFilter === bp) this.scrubFilter = null;
    };
    src.start(now);
    src.stop(now + 0.15);

    this.scrubSource = src;
    this.scrubGain = g;
  }

  public endScrub(): void {
    const active = this.getActiveDeck();
    if (this.ctx?.state === 'running' && active && this.isPlaying) {
      active.nodes.gain.gain.setTargetAtTime(active.track ? this.levelOf(active.track) : 1, this.ctx.currentTime, 0.03);
    }
    if (this.scrubGain && this.ctx?.state === 'running') {
      this.scrubGain.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.02);
    }
    this.scrubSource = null;
    this.scrubGain = null;
  }

  /** Do not mix out until the song just started has actually been heard. Two phrases, about half a minute.
   *  Measured from where the song came in, not from a +10s jump. */
  private earliestMixSec(deck: ActiveDeckState): number {
    const bpm = deck.track?.bpm || 120;
    const phrase = 1920 / bpm;
    return (deck.heardFromSec ?? deck.startOffset) + 2 * phrase;
  }

  /** Where the mix really starts: the planned phrase, but never inside the song that just came in. */
  private fireAtSec(deck: ActiveDeckState, planned: number): number {
    const cap = (deck.buffer?.duration ?? deck.track?.duration ?? planned) - 6;
    const want = Math.max(planned, this.earliestMixSec(deck));
    return Math.min(cap, want);
  }

  /** Next block of `bars` bars of a playing deck, at least `minAhead` seconds away. Auto uses a whole
   *  8-bar phrase when its planned point has already gone by (after +10s), Mix now uses 4 bars. */
  private nextBlockSec(deck: ActiveDeckState, minAhead: number, bars: 4 | 8): number {
    const track = deck.track!;
    const bar = 240 / track.bpm;
    const pos = this.getDeckPosition(deck) + minAhead;
    const end = deck.buffer?.duration ?? track.duration;
    if (bars === 8) {
      const phrase = phraseBoundaries(track).find((t) => t >= pos && t <= end - 8);
      if (phrase !== undefined) return phrase;
    }
    // Mix now, or no whole phrase left before the song ends
    const offset = (track.gridOffsetSec ?? 0) + ((track.phraseBar ?? 0) % 4) * bar;
    return offset + Math.ceil((pos - offset) / (4 * bar)) * 4 * bar;
  }

  private checkAutoTransition(): void {
    if (!this.isPlaying || this.isTransitioning || this.preparing) return;
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer || active.isLooping) return;

    const pos = this.getDeckPosition(active);
    const next = this.callbacks.getNextTransitionPlan(active.track);
    if (!next) {
      if (pos >= active.buffer.duration - 0.2) this.restartActive(0);
      return;
    }
    const cached = this.bufferCache.get(next.nextTrack.id);
    if (!cached) {
      // A mix started before the next song is ready collapses: the work takes longer than the mix.
      if (this.warmingId !== next.nextTrack.id) {
        const id = next.nextTrack.id;
        this.warmingId = id;
        this.loadingLabel = `Preparing ${next.nextTrack.title}…`;
        void this.ensureBuffer(next.nextTrack).finally(() => {
          if (this.warmingId === id) this.warmingId = null;
        });
      }
      return;
    }
    if (this.loadingLabel?.startsWith('Preparing ')) this.loadingLabel = null;
    this.prepareKeyLock(active, next.nextTrack, next.plan, cached);
    if (pos >= this.fireAtSec(active, next.plan.mixOutSec) - LOOKAHEAD_SEC) {
      void this.executeTransition(next.nextTrack, next.plan, this.fireAtSec(active, next.plan.mixOutSec));
    }
  }

  public async mixNowWith(
    overrideTechnique?: TransitionTechnique,
    scratchPattern?: ScratchPattern
  ): Promise<void> {
    if (this.ctx?.state === 'closed') this.ensureContext();
    if (!this.isPlaying) return;
    const active = this.getActiveDeck();
    if (!active?.track || this.isTransitioning || this.preparing) return;
    const next = this.callbacks.getNextTransitionPlan(active.track, overrideTechnique);
    if (!next) {
      this.setBanner('Add another song to mix into!');
      return;
    }
    const plan = scratchPattern && overrideTechnique ? { ...next.plan, scratchPattern } : next.plan;
    await this.executeTransition(next.nextTrack, plan);
  }

  /** mixAtSec is a position in the current song; without it the mix starts on the next bar */
  public async executeTransition(toTrack: Track, plan: TransitionPlan, mixAtSec?: number): Promise<void> {
    if (this.isTransitioning || this.preparing) return;
    const ctx = this.ensureContext();
    let outDeck = this.getActiveDeck();
    let inDeck = this.getOtherDeck();
    if (!outDeck.track || !outDeck.buffer) {
      await this.playTrack(toTrack, toTrack.cueInSec);
      return;
    }
    if (!this.isPlaying) return;
    if (
      outDeck.track.id === toTrack.id ||
      outDeck.track.title.trim().toLowerCase() === toTrack.title.trim().toLowerCase()
    ) {
      return;
    }

    this.preparing = true;
    const generation = this.generation;
    const inBuf = await this.ensureBuffer(toTrack);
    if (generation !== this.generation || !this.isPlaying) {
      if (generation === this.generation) this.preparing = false;
      return;
    }
    this.preparing = false;
    if (!inBuf) {
      this.setBanner(`Skipped ${toTrack.title} (audio unavailable)`);
      this.callbacks.onTrackAdvanced(outDeck.track.id, toTrack.id, plan.technique);
      return;
    }
    outDeck = this.getActiveDeck();
    inDeck = this.getOtherDeck();
    const fromTrack = outDeck.track!;
    const outBuffer = outDeck.buffer!;

    this.clearScheduledTimers();
    this.stopTransientSources();
    // A transition takes ownership of the active deck's automation. Invalidate
    // live-pad completion callbacks and clear the chopper toggle state as well
    // as cancelling their scheduled gain events below.
    this.livePadToken++;
    this.chopperToken++;
    this.chopperActive = false;
    this.chopperDeckId = null;
    this.activePad = null;
    // Cancel leftover live-pad/EQ/send automation before planning a transition,
    // while preserving the outgoing source's exact position and current speed.
    const transitionCtx = ctx.currentTime;
    const transitionPos = this.getDeckPosition(outDeck);
    const transitionRate = this.rateAt(outDeck, transitionCtx);
    const loopStart = outDeck.source?.loopStart ?? outDeck.loopStartSec;
    const loopEnd = outDeck.source?.loopEnd ?? outDeck.loopEndSec;
    this.resetDeckProcessing(outDeck, this.levelOf(outDeck.track!));
    outDeck.loopStartSec = loopStart;
    outDeck.loopEndSec = loopEnd;
    outDeck.startOffset = transitionPos;
    outDeck.startedAtCtx = transitionCtx;
    outDeck.playbackRate = transitionRate;
    outDeck.rampStartCtx = 0;
    outDeck.rampEndCtx = 0;
    outDeck.rampRate = transitionRate;
    outDeck.rateSegments = [];
    for (const source of [outDeck.source, outDeck.bassSource]) {
      if (source) source.playbackRate.setValueAtTime(transitionRate, transitionCtx);
    }
    this.stopLoopSources();
    this.isTransitioning = true;
    this.activeTransition = plan.technique;
    this.activeTransitionLabel = TECHNIQUES[plan.technique].label;

    const tech0 = plan.technique;
    let tech = tech0;
    const isBlend = BLEND_TECHNIQUES.includes(tech);
    // both songs are heard together, so speeds are matched
    let overlaps = isBlend || tech === 'loop_tighten';
    // one level per song, so it never jumps between mixes
    let inLevel = toTrack.gainTrim ?? 1;
    const outLevel = this.levelOf(fromTrack);
    const ctxNow = ctx.currentTime;
    const outPos = this.getDeckPosition(outDeck);
    const outRate = this.rateAt(outDeck, ctxNow);

    // Start on the planned bar line; if it has passed, use the next phrase
    const planned = mixAtSec !== undefined && mixAtSec > outPos + 0.3 ? mixAtSec : this.nextBlockSec(outDeck, 0.6, mixAtSec === undefined ? 4 : 8);
    // Fit both grids to the drum hits around the mix, as a DJ would by ear
    const outBeatStart = fitLocalBeat(outBuffer, planned, 60 / fromTrack.bpm);
    const inBeat = fitLocalBeat(inBuf, plan.mixInSec, 60 / toTrack.bpm);
    const midAt = Math.min(outBuffer.duration - 0.5, planned + 8 * outBeatStart.periodSec * 4);
    const midBeat = fitLocalBeat(outBuffer, midAt, outBeatStart.periodSec);
    const horizon = Math.min(outBuffer.duration - 0.5, planned + 16 * outBeatStart.periodSec * 4);
    const laterBeat = fitLocalBeat(outBuffer, horizon, outBeatStart.periodSec);
    const periods = [outBeatStart, midBeat, laterBeat].filter((b) => b.reliable).map((b) => b.periodSec);
    const outBeat = {
      ...outBeatStart,
      periodSec: periods.length ? periods.reduce((s, p) => s + p, 0) / periods.length : outBeatStart.periodSec,
    };
    // Half-time and double-time are not a blend. Matching them means an octave of pitch.
    const ratio = toTrack.bpm / fromTrack.bpm;
    if (overlaps && (ratio < 0.75 || ratio > 1.33)) {
      tech = 'phrase_cut';
      overlaps = false;
    }
    // A platter nudge is a few tens of milliseconds. A bigger "correction" is the
    // detector locking onto a snare, which puts the whole mix off the kick.
    const platter = (offsetSec: number, reliable: boolean) =>
      reliable && Math.abs(offsetSec) <= 0.03 ? offsetSec : 0;
    let startPos = planned + platter(outBeat.offsetSec, outBeatStart.reliable);
    while (startPos < outPos + 0.05) startPos += outBeat.periodSec * 4;
    if (startPos > outBuffer.duration - 0.5) startPos = outPos + 0.1;
    // `now` is the moment the mix begins, which may be a few seconds ahead
    const now0 = ctxNow + (startPos - outPos) / outRate;
    let now = now0;

    const barSec = (4 * outBeat.periodSec) / outRate;
    const beatSec = barSec / 4;
    // Shorten the mix if the old song has less audio left than planned
    const room = (outBuffer.duration - startPos) / outRate;
    let bars: number = plan.bars;
    while (bars > 1 && bars * barSec > room + 0.2) bars /= 2;
    let rawDur = bars * barSec;

    this.transitionStartCtx = now;
    this.transitionDurSec = rawDur;

    const nominalPeriod = 60 / fromTrack.bpm;
    if (Math.abs(outBeat.periodSec / nominalPeriod - 1) > 0.02) outBeat.periodSec = nominalPeriod;
    const entrySec = Math.max(0, Math.min(inBuf.duration - 1, plan.mixInSec + platter(inBeat.offsetSec, inBeat.reliable)));
    let releaseSec = entrySec;
    const scratchSourceSec = Math.max(0, Math.min(inBuf.duration - 1, toTrack.dropSec));
    let syncRate = 1;
    if (overlaps && plan.syncRate !== 1) {
      // keep the planned half/double-time relationship, using the measured beat lengths
      const rough = 60 / toTrack.bpm / (60 / fromTrack.bpm / outRate);
      const octave = 2 ** Math.round(Math.log2(plan.syncRate / rough));
      syncRate = (inBeat.periodSec / (outBeat.periodSec / outRate)) * octave;
    } else if (overlaps && Math.abs(toTrack.bpm / fromTrack.bpm - 1) < 0.08) {
      syncRate = inBeat.periodSec / (outBeat.periodSec / outRate);
    }
    const nominalRate = (60 / toTrack.bpm) / ((60 / fromTrack.bpm) / Math.max(0.5, outRate));
    if (!Number.isFinite(syncRate) || syncRate <= 0) syncRate = nominalRate;
    // A wild measured tempo is the beat detector, not the song. Trust the analysed BPM.
    if (overlaps && plan.syncRate === 1 && Math.abs(syncRate / nominalRate - 1) > 0.012) syncRate = nominalRate;
    if (overlaps && (syncRate < 0.92 || syncRate > 1.08)) {
      syncRate = Math.min(1.08, Math.max(0.92, nominalRate));
    }
    // Beatmatch with the pitch fader. If the corrected copy is ready, the next song plays from it and keeps its key.
    const job = this.keyLocked;
    const expectedKey = `${toTrack.id} ${plan.syncRate.toFixed(3)} ${plan.mixInSec.toFixed(1)} ${plan.bars}`;
    const lockedBuf =
      overlaps && job?.buffer && job.key === expectedKey && Math.abs(job.rate - syncRate) < 0.012 ? job.buffer : null;
    const inPlayBuf = lockedBuf ?? inBuf;
    const inPlayAt = entrySec;
    const inPlayRate = syncRate;

    // The preparation above can take longer than the mix. Land 4 bars on, so it stays on the phrase.
    const heard = this.getDeckPosition(outDeck);
    const gridBar = outBeat.periodSec * 4;
    let snapped = startPos;
    while (snapped < heard + 0.35 * Math.max(0.5, outRate)) snapped += 4 * gridBar;
    if (snapped < outBuffer.duration - 0.45) startPos = snapped;
    now = ctx.currentTime + Math.max(0.35, (startPos - heard) / Math.max(0.5, outRate));
    const lead = now - ctx.currentTime;
    this.transitionStartCtx = now;
    this.transitionDurSec = rawDur;

    // Match the loudness of the parts that actually meet: what is leaving now against what the next song
    // plays once it has taken over. Kept within 3 dB of the song's own level.
    const meets = entrySec + (overlaps ? bars * 4 * inBeat.periodSec : 0);
    const leavingLoud = loudness(outBuffer, startPos - 4 * 4 * outBeat.periodSec, startPos + rawDur * outRate);
    const arrivingLoud = loudness(inBuf, meets, meets + 8 * 4 * inBeat.periodSec);
    if (leavingLoud > 0 && arrivingLoud > 0) {
      inLevel = Math.min(inLevel * 1.41, Math.max(inLevel * 0.71, (outLevel * leavingLoud) / arrivingLoud));
    }
    this.levels.set(toTrack.id, inLevel);

    this.runningMix = { plan: { ...plan, mixInSec: entrySec, syncRate }, bars, startPos };

    outDeck.role = 'outgoing';
    inDeck.role = 'incoming';
    this.resetDeckProcessing(inDeck, 0);

    // Tempo-synced delay
    this.delayNode!.delayTime.cancelScheduledValues(ctxNow);
    // Echo out: one beat of the NEXT song, so the repeats land on its beats even across a tempo jump.
    // Other effects stay on three quarters of a beat of the song being left.
    this.delayNode!.delayTime.setValueAtTime(Math.min(1.5, plan.technique === 'echo_out' ? 60 / toTrack.bpm : beatSec * 0.75), now);
    this.delayFeedback!.gain.cancelScheduledValues(ctxNow);
    // echo_out owns its complete feedback envelope from throwAt onward.
    if (tech !== 'echo_out') this.delayFeedback!.gain.setValueAtTime(0.2, now);
    outDeck.nodes.delaySend.gain.cancelScheduledValues(ctxNow);
    outDeck.nodes.delaySend.gain.setValueAtTime(0, now);

    if (plan.fx.riserRoll && ['drop_swap', 'fakeout_drop', 'spiral_riser', 'slip_roll'].includes(tech)) {
      const build = rawDur * 0.98;
      this.triggerNoiseRiser(build, 0.28, lead);
      this.triggerSnareRoll(60 / beatSec, build, 0.26, lead);
    }
    if (plan.fx.reverseSwell && ['space_drop', 'backspin', 'fakeout_drop'].includes(tech)) {
      const swell = Math.min(1.5, rawDur * 0.5);
      // ends exactly where the new song hits
      this.triggerReverseSwell(swell, 0.3, lead + (tech === 'space_drop' ? rawDur / 2 : rawDur) - swell);
    }

    const hitPoint = rawDur;
    const hitCtx = now + hitPoint;
    /** The bar near `around` that is drums rather than a vocal, so a loop or a roll has something to grab. */
    const drumStart = (track: Track, around: number, beat: number) => {
      const bar = beat * 4;
      const off = track.gridOffsetSec ?? 0;
      let bestT = Math.max(0, around - bar);
      let best = -99;
      for (let k = -3; k <= 0; k++) {
        const t = Math.max(0, around + k * bar);
        const i = Math.max(0, Math.round((t - off) / bar));
        const bass = track.barBass?.[i] ?? 0.45;
        const vocal = track.barVocal?.[i] ?? 0;
        const prev = track.barBass?.[i - 1] ?? bass;
        if (vocal > 0.45) continue;
        const score = bass - vocal * 1.6 - Math.abs(bass - prev) * 1.4;
        if (score > best) {
          best = score;
          bestT = t;
        }
      }
      return bestT;
    };
    /** Open a highpass so the click of the kick leaves with the bass. */
    const cutKick = (deck: ActiveDeckState, t0: number, t1: number) => {
      const a = Math.min(t0, t1);
      const b = Math.max(a + 0.05, t1);
      deck.nodes.body.frequency.setValueAtTime(BASS_HZ, a);
      deck.nodes.body2.frequency.setValueAtTime(BASS_HZ, a);
      deck.nodes.body.frequency.exponentialRampToValueAtTime(240, b);
      deck.nodes.body2.frequency.exponentialRampToValueAtTime(240, b);
    };
    const kickBack = (deck: ActiveDeckState, t: number) => {
      deck.nodes.body.frequency.setValueAtTime(BASS_HZ, t);
      deck.nodes.body2.frequency.setValueAtTime(BASS_HZ, t);
    };
    // Total length of the move; blends end at rawDur
    let endAfter = rawDur;

    /** Keeps the old song at full level until the mix begins, and drops any ramp left by the previous join */
    const holdOut = () => {
      outDeck.nodes.gain.gain.cancelScheduledValues(ctxNow);
      outDeck.nodes.bass.gain.cancelScheduledValues(ctxNow);
      outDeck.nodes.vocal.gain.cancelScheduledValues(ctxNow);
      outDeck.nodes.body.frequency.cancelScheduledValues(ctxNow);
      outDeck.nodes.body2.frequency.cancelScheduledValues(ctxNow);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.vocal.gain.setValueAtTime(1, now);
      outDeck.nodes.body.frequency.setValueAtTime(BASS_HZ, now);
      outDeck.nodes.body2.frequency.setValueAtTime(BASS_HZ, now);
    };
    /** Brings the new song in at full level on a given moment */
    const landAt = (when: number) => {
      this.startDeckPlayback(inDeck, inBuf, toTrack, releaseSec, 1, false, 4, when);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel, when);
    };
    /** The new song stays under until a phrase 1, then it takes the channel. One voice, not two. */
    const takeOver = (swap: number) => {
      const under = inLevel * 0.08;
      const rise = Math.max(now + beatSec, Math.min(swap - beatSec, now + barSec * 2));
      const hold = Math.max(rise + 0.03, Math.min(swap, hitCtx - beatSec));
      const full = Math.min(hitCtx, Math.max(hold + beatSec * 0.5, swap + beatSec * 0.5));
      inDeck.nodes.gain.gain.linearRampToValueAtTime(under, rise);
      inDeck.nodes.gain.gain.setValueAtTime(under, hold);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, full);
      const outEnd = Math.min(hitCtx, swap + barSec);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, Math.max(now + 0.02, swap));
      outDeck.nodes.gain.gain.exponentialRampToValueAtTime(0.0001, Math.max(swap + beatSec, outEnd));
    };
    /** Starts the new song silently, speed-matched, under the old one */
    const startUnder = () => {
      this.startDeckPlayback(inDeck, inPlayBuf, toTrack, inPlayAt, inPlayRate, false, 4, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
    };
    /** Audio-clocked sweep using fixed filter types and a short equal-power-style handoff. */
    const sweep = (deck: ActiveDeckState, type: BiquadFilterType, from: number, to: number, t0: number, t1: number) => {
      if (type !== 'highpass' && type !== 'lowpass') return;
      const target = type === 'highpass' ? deck.nodes.filterHighpass : deck.nodes.filterLowpass;
      const targetGain = type === 'highpass' ? deck.nodes.filterHighpassGain : deck.nodes.filterLowpassGain;
      const otherGain = type === 'highpass' ? deck.nodes.filterLowpassGain : deck.nodes.filterHighpassGain;
      const handoff = Math.min(0.02, Math.max(0.005, (t1 - t0) * 0.02));
      for (const path of [deck.nodes.filterDryGain, deck.nodes.filterHighpassGain, deck.nodes.filterLowpassGain]) {
        path.gain.cancelAndHoldAtTime(t0);
      }
      target.frequency.cancelScheduledValues(ctxNow);
      target.frequency.setValueAtTime(from, t0);
      target.frequency.exponentialRampToValueAtTime(to, Math.max(t0 + 0.001, t1));
      targetGain.gain.linearRampToValueAtTime(1, t0 + handoff);
      deck.nodes.filterDryGain.gain.linearRampToValueAtTime(0, t0 + handoff);
      otherGain.gain.linearRampToValueAtTime(0, t0 + handoff);
    };
    /** Loops a stretch of a song from one moment to another */
    const loopPlay = (
      buffer: AudioBuffer,
      into: AudioNode,
      fromSec: number,
      lengthSec: number,
      rate: number,
      t0: number,
      t1: number,
      bassInto?: AudioNode
    ) => {
      const safeFrom = Math.max(0, Math.min(buffer.duration, fromSec));
      const loopEndBase = Math.min(buffer.duration, safeFrom + Math.max(0, lengthSec));
      const requestedLength = loopEndBase - safeFrom;
      const loopSamples = Math.round(requestedLength * buffer.sampleRate);
      if (loopSamples < 2 || t1 <= t0 || rate <= 0) return;
      const loopLength = loopSamples / buffer.sampleRate;
      const maxStart = Math.max(0, buffer.duration - loopLength);
      const loopStartBase = Math.min(maxStart, safeFrom);
      const src = ctx.createBufferSource();
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
      const offset = findBestLoopOffset(channels, buffer.sampleRate, loopStartBase, loopLength, 0.005);
      const loopStart = Math.max(0, Math.min(maxStart, Math.round((loopStartBase + offset) * buffer.sampleRate) / buffer.sampleRate));
      const loopEnd = loopStart + loopLength;
      const envelope = ctx.createGain();
      const fade = Math.min(0.005, Math.max(0.001, (t1 - t0) * 0.1));
      envelope.gain.setValueAtTime(0.0001, t0);
      envelope.gain.linearRampToValueAtTime(1, t0 + fade);
      envelope.gain.setValueAtTime(1, Math.max(t0 + fade, t1 - fade));
      envelope.gain.linearRampToValueAtTime(0.0001, t1);
      src.buffer = buffer;
      src.playbackRate.value = rate;
      src.loop = true;
      src.loopStart = loopStart;
      src.loopEnd = loopEnd;
      src.connect(envelope);
      envelope.connect(into);
      if (bassInto) envelope.connect(bassInto);
      src.start(t0, loopStart);
      src.stop(t1);
      src.onended = () => {
        try {
          src.disconnect();
          envelope.disconnect();
        } catch {
          // context may already be closed
        }
        this.loopSources = this.loopSources.filter((item) => item !== src);
      };
      this.loopSources.push(src);
    };
    /** The last bar of the old song, halved again and again between two moments */
    const tightenLoop = (from: number, to: number) => {
      const beat = outBeat.periodSec; // song time
      const loopFrom = drumStart(fromTrack, startPos, beat);
      const step = (to - from) / 4;
      [4, 2, 1, 0.5].forEach((beats, i) =>
        loopPlay(outBuffer, outDeck.nodes.low, loopFrom, beats * beat, outRate, from + step * i, from + step * (i + 1), outDeck.nodes.crossover)
      );
      // Crossfade the original playhead out while the first loop fades in.
      // Keep the source alive until transition completion so abort can restore it.
      outDeck.nodes.sourceGain.gain.cancelAndHoldAtTime(from);
      outDeck.nodes.sourceGain.gain.linearRampToValueAtTime(0.0001, from + 0.006);
    };
    holdOut();

    if (tech === 'scratch_cut') {
      releaseSec = transientAt(inBuf, entrySec);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - beatSec);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      this.fireScratchPattern(inBuf, releaseSec, fromTrack.bpm, plan.scratchPattern, Math.max(0.25, hitPoint - 0.04), lead, inLevel);
      landAt(hitCtx);
    } else if (tech === 'backspin') {
      outDeck.nodes.gain.gain.setValueAtTime(outLevel * 0.24, now + 0.01);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      this.fireBackspinBuffer(outBuffer, Math.max(2, startPos), hitPoint, outDeck.nodes.gain, lead);
      landAt(hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.85, lead + hitPoint);
    } else if (tech === 'slip_roll') {
      // The record keeps time underneath, but duck its dry path while the repeated
      // slice plays. Without this, the roll is layered at near full programme level.
      const rollFrom = Math.max(now, hitCtx - beatSec * 4);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, rollFrom);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * 0.12, rollFrom + 0.02);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel * 0.12, hitCtx - 0.03);
      const slice = createForwardSlice(ctx, outBuffer, drumStart(fromTrack, startPos, outBeat.periodSec), outBeat.periodSec / 2);
      let cursor = rollFrom - now;
      while (cursor < hitPoint - 0.02) {
        const p = cursor / hitPoint;
        const div = p < 0.55 ? beatSec / 2 : p < 0.8 ? beatSec / 4 : beatSec / 8;
        const src = ctx.createBufferSource();
        src.buffer = slice;
        src.playbackRate.value = outRate;
        const g = ctx.createGain();
        const sliceStart = now + cursor;
        const sliceDuration = Math.min(div * 0.97, hitPoint - cursor);
        const attack = Math.min(0.004, sliceDuration * 0.2);
        const release = Math.min(0.004, sliceDuration * 0.2);
        const sliceEnd = sliceStart + sliceDuration;
        const sliceLevel = 0.85 * outLevel;
        g.gain.setValueAtTime(0.0001, sliceStart);
        g.gain.linearRampToValueAtTime(sliceLevel, sliceStart + attack);
        g.gain.setValueAtTime(sliceLevel, sliceEnd - release);
        g.gain.linearRampToValueAtTime(0.0001, sliceEnd);
        src.connect(g);
        g.connect(this.liveFilter!);
        this.disconnectOnEnded(src, [g]);
        src.start(sliceStart);
        src.stop(sliceStart + div);
        cursor += div;
      }
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      landAt(hitCtx);
    } else if (tech === 'fakeout_drop') {
      // One beat of silence, not a bar and a half, and the next record is the hit.
      const blackoutStart = hitCtx - beatSec;
      sweep(outDeck, 'highpass', 80, 1400, blackoutStart - beatSec, blackoutStart);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, blackoutStart - 0.02);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, blackoutStart);
      landAt(hitCtx);
      if (plan.showcase) this.triggerSubBoom(0.45, lead + hitPoint);
    } else if (tech === 'loop_build') {
      // Loops get shorter, the beat never stops. Bass leaves on the last bar. The drop is the payoff.
      tightenLoop(now, hitCtx);
      const arm = hitCtx - beatSec * 4;
      outDeck.nodes.bass.gain.setValueAtTime(1, arm);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, hitCtx - beatSec);
      cutKick(outDeck, arm, hitCtx - beatSec);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.03);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx + beatSec * 0.25);
      landAt(hitCtx);
      if (plan.fx.subBoom && plan.showcase) this.triggerSubBoom(0.7, lead + hitPoint);
    } else if (tech === 'loop_tighten') {
      // the new song builds underneath while the old one loops tighter; no break in the beat
      startUnder();
      tightenLoop(now + rawDur / 2, hitCtx);
      const underAt = Math.max(now + beatSec, Math.min(now + barSec * 2, hitCtx - beatSec * 2));
      const holdAt = Math.max(underAt + 0.03, hitCtx - beatSec);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.4, underAt);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel * 0.4, Math.min(holdAt, hitCtx - 0.05));
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, hitCtx);
      // one bass line: the new song's arrives with its drop
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, hitCtx - 0.02);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, hitCtx);
      kickBack(inDeck, hitCtx);
      inDeck.nodes.mid.gain.setValueAtTime(plan.midCutDb, now);
      inDeck.nodes.mid.gain.setValueAtTime(plan.midCutDb, hitCtx - beatSec);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(0, hitCtx);
      const arm = hitCtx - beatSec * 4;
      outDeck.nodes.bass.gain.setValueAtTime(1, arm);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, hitCtx - beatSec);
      cutKick(outDeck, arm, hitCtx - beatSec);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, arm);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx + beatSec * 0.25);
      if (plan.fx.subBoom && plan.showcase) this.triggerSubBoom(0.55, lead + hitPoint);
    } else if (tech === 'intro_loop') {
      // loop the new song's opening under the old one, then let it play on when the bass changes over
      const half = now + rawDur / 2;
      const loopBars = Math.max(1, Math.min(4, bars / 2));
      const loopSec = loopBars * 4 * inBeat.periodSec;
      const loopEnd = Math.min(inBuf.duration - 1, entrySec + loopSec);
      this.startDeckPlayback(inDeck, inBuf, toTrack, loopEnd, syncRate, false, 4, half);
      loopPlay(inBuf, inDeck.nodes.low, entrySec, loopSec, syncRate, now, half, inDeck.nodes.crossover);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      takeOver(half);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, half - 0.02);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, half);
      outDeck.nodes.bass.gain.setValueAtTime(1, half - 0.02);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, half);
      sweep(outDeck, 'highpass', 20, 900, half, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, half);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
    } else if (tech === 'drop_tease') {
      // One bar of the next drop, then this record again, then the real drop.
      const tease = ctx.createBufferSource();
      tease.buffer = inBuf;
      tease.connect(inDeck.nodes.low);
      tease.connect(inDeck.nodes.crossover);
      this.disconnectOnEnded(tease);
      tease.start(now, entrySec);
      tease.stop(now + beatSec * 4 + 0.05);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now + beatSec * 4);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now);
      landAt(hitCtx);
    } else if (tech === 'drop_swap') {
      // The groove stays until the last two beats. Bass leaves on the 1, and the new drop is already there.
      const arm = hitCtx - beatSec * 2;
      outDeck.nodes.bass.gain.setValueAtTime(1, arm);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, hitCtx);
      cutKick(outDeck, arm, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.03);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx + 0.04);
      landAt(hitCtx);
      if (plan.fx.subBoom && plan.showcase) this.triggerSubBoom(0.7, lead + hitPoint);
    } else if (tech === 'phrase_cut') {
      // Only used when the tempos cannot lock. Still a fade across a bar, not a chop.
      const fade = Math.max(beatSec * 4, 1);
      const cut = hitCtx;
      const from = Math.max(now, cut - fade);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, from);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, cut);
      this.startDeckPlayback(inDeck, inBuf, toTrack, releaseSec, 1, false, 4, from);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, from);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, cut);
    } else if (tech === 'spiral_riser') {
      // The groove stays. The riser only covers the last two bars, and the drop is the record.
      const arm = hitCtx - beatSec * 8;
      this.delayFeedback!.gain.setValueAtTime(0.55, arm);
      this.delayNode!.delayTime.setValueAtTime(beatSec * 0.5, arm);
      this.delayNode!.delayTime.exponentialRampToValueAtTime(Math.max(0.075, beatSec * 0.16), hitCtx);
      outDeck.nodes.delaySend.gain.setValueAtTime(0.0001, arm);
      outDeck.nodes.delaySend.gain.linearRampToValueAtTime(0.7, hitCtx - beatSec);
      outDeck.nodes.delaySend.gain.setValueAtTime(0.0001, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.03);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      this.triggerNoiseRiser(Math.min(hitPoint, beatSec * 8), 0.22, lead + Math.max(0, hitPoint - beatSec * 8));
      landAt(hitCtx);
    } else if (tech === 'space_drop') {
      // Wash the outgoing song away. The next song's drop, not a fade, answers it.
      sweep(outDeck, 'highpass', 180, 2400, now, hitCtx);
      outDeck.nodes.reverbSend.gain.setValueAtTime(0.2, now);
      outDeck.nodes.reverbSend.gain.linearRampToValueAtTime(0.8, hitCtx - beatSec);
      outDeck.nodes.reverbSend.gain.setValueAtTime(0.0001, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - beatSec);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      landAt(hitCtx);
    } else if (tech === 'dub_brake' || tech === 'vinyl_brake') {
      if (tech === 'dub_brake') {
        this.delayFeedback!.gain.setValueAtTime(0.7, now);
        outDeck.nodes.delaySend.gain.setValueAtTime(0.88, now);
        outDeck.nodes.delaySend.gain.exponentialRampToValueAtTime(0.0001, hitCtx);
      }
      if (outDeck.source) {
        const brakeRate = outRate;
        outDeck.rateSegments = [{ startCtx: now, endCtx: hitCtx, from: brakeRate, to: 0.05, curve: 'exponential' }];
        outDeck.rampStartCtx = 0;
        outDeck.rampEndCtx = 0;
        outDeck.rampRate = brakeRate;
        outDeck.source.playbackRate.cancelScheduledValues(ctxNow);
        outDeck.source.playbackRate.setValueAtTime(brakeRate, now);
        outDeck.source.playbackRate.exponentialRampToValueAtTime(0.05, hitCtx);
        if (outDeck.bassSource) {
          outDeck.bassSource.playbackRate.cancelScheduledValues(ctxNow);
          outDeck.bassSource.playbackRate.setValueAtTime(brakeRate, now);
          outDeck.bassSource.playbackRate.exponentialRampToValueAtTime(0.05, hitCtx);
        }
      }
      sweep(outDeck, 'lowpass', 20000, 240, now, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      landAt(hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.82, lead + hitPoint);
    } else if (tech === 'echo_out') {
      // The old song's last beat is thrown into the echo, which rings out over two bars
      // while the next song starts on the 1.
      const newBeat = 60 / toTrack.bpm;
      const throwAt = Math.max(ctxNow, now - beatSec);
      const tail = newBeat * 8;
      this.startDeckPlayback(inDeck, inBuf, toTrack, releaseSec, 1, false, 4, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.bass.gain.setValueAtTime(1, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.6, now + 0.04);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, now + newBeat * 4);
      this.delayNode!.delayTime.setValueAtTime(Math.min(1, newBeat * 0.75), throwAt);
      this.delayFeedback!.gain.setValueAtTime(0.62, throwAt);
      this.delayFeedback!.gain.setValueAtTime(0.62, now);
      this.delayFeedback!.gain.setValueAtTime(0.62, now + newBeat * 2);
      this.delayFeedback!.gain.linearRampToValueAtTime(0.05, now + tail);
      outDeck.nodes.delaySend.gain.setValueAtTime(0, throwAt);
      outDeck.nodes.delaySend.gain.linearRampToValueAtTime(1.3, throwAt + 0.02);
      outDeck.nodes.delaySend.gain.setValueAtTime(1.3, now);
      outDeck.nodes.delaySend.gain.linearRampToValueAtTime(0.0001, now + newBeat * 0.5);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.0001, now + newBeat * 0.35);
      cutKick(outDeck, now, now + newBeat * 0.35);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, now + newBeat * 0.5);
      endAfter = tail;
    } else if (tech === 'double_drop') {
      startUnder();
      inDeck.nodes.bass.gain.setValueAtTime(0.0158, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.4, now + rawDur * 0.3);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel * 0.4, now + rawDur / 2 - beatSec);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, now + rawDur / 2 + beatSec * 0.5);
      outDeck.nodes.mid.gain.setValueAtTime(-4, now);
      outDeck.nodes.bass.gain.setValueAtTime(1, now + rawDur / 2 - 0.02);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.0158, now + rawDur / 2);
      inDeck.nodes.bass.gain.setValueAtTime(0.0158, now + rawDur / 2 - 0.02);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, now + rawDur / 2);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now + rawDur / 2);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, Math.min(hitCtx, now + rawDur / 2 + barSec * 2));
      if (plan.showcase) this.triggerSubBoom(0.4, lead + rawDur / 2);
    } else if (tech === 'bass_swap' || tech === 'filter_blend') {
      // Three moves a listener can hear: the next song rises under the old one, the bass changes
      // hands on a downbeat half way, then the old song is turned down and is gone on the phrase.
      startUnder();
      const hand = hitCtx;
      const rise = now + Math.min(barSec, rawDur / 4);
      const gone = hand + beatSec * 2;
      const clash = plan.midCutDb <= -12;
      // swap half way, unless the next song has no bass there yet; then on the last 1
      const half = Math.round(bars / 2);
      const swapBar = Math.round((entrySec + half * 4 * inBeat.periodSec - (toTrack.gridOffsetSec ?? 0)) / (240 / toTrack.bpm));
      const bassThere = toTrack.barBass?.length ? [swapBar, swapBar + 1].every((i) => (toTrack.barBass![i] ?? 0) >= 0.25) : true;
      const swap = bars >= 2 && bassThere ? now + half * barSec : hand;
      const x = beatSec * 0.5;
      inDeck.nodes.gain.gain.cancelScheduledValues(now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      // keys that clash: the new song stays further under until the swap, and the old one leaves faster after it
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * (clash ? 0.5 : 0.75), rise);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, Math.max(hand, swap + beatSec));
      // the old song stays up until the swap, then comes down in steps a listener can follow
      const downFrom = swap < hand - beatSec ? swap : hand - barSec;
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, Math.max(now, downFrom));
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * (clash ? 0.4 : 0.75), (Math.max(now, downFrom) + hand) / 2);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * (clash ? 0.15 : 0.4), hand);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, gone);
      // if both songs might sing, the new voice stays down until the 1
      const voice = (plan.vocalClashBars ?? 0) > 0 ? 0.3 : 1;
      inDeck.nodes.vocal.gain.setValueAtTime(voice, now);
      inDeck.nodes.vocal.gain.setValueAtTime(voice, hand - x);
      inDeck.nodes.vocal.gain.linearRampToValueAtTime(1, hand);
      // the new kick is held back until the swap; the hats and snare are heard from the start
      inDeck.nodes.body.frequency.cancelScheduledValues(now);
      inDeck.nodes.body2.frequency.cancelScheduledValues(now);
      const held = clash ? 600 : 200;
      inDeck.nodes.body.frequency.setValueAtTime(held, now);
      inDeck.nodes.body2.frequency.setValueAtTime(held, now);
      inDeck.nodes.body.frequency.setValueAtTime(held, Math.max(now, swap - barSec));
      inDeck.nodes.body2.frequency.setValueAtTime(held, Math.max(now, swap - barSec));
      inDeck.nodes.body.frequency.exponentialRampToValueAtTime(BASS_HZ, swap);
      inDeck.nodes.body2.frequency.exponentialRampToValueAtTime(BASS_HZ, swap);
      // EQ: the new song's mids open gradually, the old song's close after the swap
      inDeck.nodes.high.gain.setValueAtTime(clash ? 3 : 2, now);
      inDeck.nodes.high.gain.linearRampToValueAtTime(0, hand);
      // (keys that clash keep the new notes low until the swap)
      const mid = clash ? -18 : -4;
      inDeck.nodes.mid.gain.setValueAtTime(mid, now);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(clash ? mid : -1, swap);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(0, Math.max(hand, swap + beatSec));
      outDeck.nodes.mid.gain.setValueAtTime(0, Math.max(now, downFrom));
      outDeck.nodes.mid.gain.linearRampToValueAtTime(-12, hand);
      inDeck.nodes.crossover.frequency.setValueAtTime(BASS_HZ, now);
      inDeck.nodes.bassLp.frequency.setValueAtTime(BASS_HZ, now);
      // one bass line: the two cross in the half beat before the downbeat, so the 1 arrives with the new bass
      inDeck.nodes.bass.gain.setValueAtTime(0.005, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.005, swap - x);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.bass.gain.setValueAtTime(1, swap - x);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.005, swap);
      cutKick(outDeck, swap - x, swap);
      endAfter = rawDur + beatSec * 2;
      // the filter move: the old song thins from the swap all the way to its exit
      if (tech === 'filter_blend') sweep(outDeck, 'highpass', 20, 1500, downFrom, gone);
    } else if (tech === 'harmonic_fade' || tech === 'long_eq_blend') {
      // Same key: the old melody leads until the phrase, then the new one. Bass swaps on that 1.
      startUnder();
      const swap = Math.min(hitCtx - beatSec, now + Math.max(1, Math.round((rawDur * 0.5) / barSec)) * barSec);
      takeOver(swap);
      inDeck.nodes.mid.gain.setValueAtTime(-16, now);
      inDeck.nodes.mid.gain.setValueAtTime(-16, swap - beatSec);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(0, swap + beatSec);
      outDeck.nodes.mid.gain.setValueAtTime(0, swap - beatSec);
      outDeck.nodes.mid.gain.linearRampToValueAtTime(-16, swap + beatSec);
      const bassCut = swap - beatSec * 0.25;
      inDeck.nodes.bass.gain.setValueAtTime(0.005, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.005, bassCut);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.005, bassCut);
      cutKick(outDeck, bassCut - beatSec * 0.15, swap);
      kickBack(inDeck, swap);
    } else if (tech === 'phrase_fade') {
      // Soft volume crossfade on the phrase. Bass still swaps on the 1.
      startUnder();
      const swap = hitCtx;
      inDeck.nodes.gain.gain.cancelScheduledValues(now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, swap + beatSec * 4);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - beatSec * 0.5);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, swap);
      endAfter = rawDur + beatSec * 4;
    } else if (tech === 'breakdown_swap') {
      // Enter during a quieter section. Bass still hands over cleanly.
      startUnder();
      const swap = hitCtx;
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - beatSec);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, swap);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, swap + beatSec * 4);
      endAfter = rawDur + beatSec * 4;
    } else if (tech === 'loop_roll') {
      // Replace the dry playhead on the audio clock. A second scheduled source
      // takes over halfway with a half-bar loop; no timer mutates loop properties.
      const loopFrom = drumStart(fromTrack, startPos, outBeat.periodSec);
      const loopLen = 4 * outBeat.periodSec;
      // Tighten only at a whole-loop boundary so the second source starts in phase.
      const tightenAt = Math.min(hitCtx, now + Math.max(loopLen, Math.round((rawDur * 0.5) / loopLen) * loopLen));
      const releaseAt = hitCtx + beatSec;
      if (outDeck.source) {
        outDeck.nodes.sourceGain.gain.cancelScheduledValues(ctxNow);
        outDeck.nodes.sourceGain.gain.setValueAtTime(1, now);
        outDeck.nodes.sourceGain.gain.linearRampToValueAtTime(0.0001, now + 0.02);
      }
      const firstLoopEnd = tightenAt < hitCtx - 0.02 ? tightenAt : releaseAt;
      loopPlay(outBuffer, outDeck.nodes.low, loopFrom, loopLen, outRate, now, firstLoopEnd, outDeck.nodes.crossover);
      if (tightenAt < hitCtx - 0.02) {
        loopPlay(outBuffer, outDeck.nodes.low, loopFrom, loopLen / 2, outRate, tightenAt, releaseAt, outDeck.nodes.crossover);
      }
      startUnder();
      const swap = hitCtx;
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - beatSec);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, releaseAt);
      endAfter = rawDur + beatSec;
    } else {
      // harmonic_fade / loop_bridge
      startUnder();
      const swap = Math.min(hitCtx - beatSec, now + Math.max(1, Math.round((rawDur * 0.5) / barSec)) * barSec);
      if (tech === 'loop_bridge' && outDeck.source) {
        const loopFrom = drumStart(fromTrack, startPos, outBeat.periodSec);
        const loopLen = 4 * outBeat.periodSec;
        const releaseAt = Math.min(hitCtx, swap + barSec);
        outDeck.nodes.sourceGain.gain.cancelScheduledValues(ctxNow);
        outDeck.nodes.sourceGain.gain.setValueAtTime(1, now);
        outDeck.nodes.sourceGain.gain.linearRampToValueAtTime(0.0001, now + 0.02);
        loopPlay(outBuffer, outDeck.nodes.low, loopFrom, loopLen, outRate, now, releaseAt, outDeck.nodes.crossover);
      }
      takeOver(swap);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - 0.02);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, swap - 0.02);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, swap);
      cutKick(outDeck, swap - beatSec, swap);
      kickBack(inDeck, swap);
    }

    // Blends get their impact on the bar where the bass changes over
    if (plan.punch && (tech === 'bass_swap' || tech === 'filter_blend')) {
      const build = Math.min(2 * barSec, rawDur / 2);
      if (plan.fx.riserRoll) this.triggerNoiseRiser(build, 0.2, lead + rawDur / 2 - build);
      // the incoming bass is the impact in a blend; the extra boom is for Showcase only
      if (plan.fx.subBoom && plan.showcase) this.triggerSubBoom(0.45, lead + rawDur / 2);
    }

    this.activeTransition = tech;
    this.activeTransitionLabel = TECHNIQUES[tech].label;
    this.setBanner(`${TECHNIQUES[tech].label} → ${toTrack.title}`, (lead + endAfter) * 1000 + 800);

    this.recorder?.start(
      {
        from: fromTrack.title,
        to: toTrack.title,
        move: TECHNIQUES[tech].label,
        outSec: Math.round(startPos * 10) / 10,
        inSec: Math.round(entrySec * 10) / 10,
        bars,
        rate: Math.round(syncRate * 1000) / 1000,
      },
      this.transitionStartCtx,
      this.transitionStartCtx + endAfter
    );

    const swapIn = Math.max(0.05, this.transitionStartCtx + endAfter - ctx.currentTime);
    this.transitionDurSec = endAfter;
    const finishAt = this.transitionStartCtx + endAfter;
    const finishTransition = () => {
      if (this.ctx !== ctx || generation !== this.generation || !this.isTransitioning) return;
      if (ctx.state === 'closed') {
        this.dispose();
        return;
      }
      const remaining = finishAt - ctx.currentTime;
      if (remaining > 0.02) {
        const retryMs = ctx.state === 'running' ? Math.max(20, remaining * 1000 + 20) : 250;
        this.transitionTimer = window.setTimeout(finishTransition, retryMs);
        return;
      }
      this.transitionTimer = null;
      this.stopDeckSource(outDeck);
      this.resetDeckProcessing(outDeck, 0);
      outDeck.role = 'idle';
      outDeck.isLooping = false;

      const t = ctx.currentTime;
      if (inDeck.source && syncRate !== 1) {
        const glide = 8 * (240 / toTrack.bpm);
        const played = this.playedSeconds(inDeck, t);
        inDeck.startOffset += played;
        inDeck.startedAtCtx = t;
        inDeck.rampStartCtx = t;
        inDeck.rampEndCtx = t + glide;
        inDeck.rampRate = 1;
        inDeck.source.playbackRate.cancelScheduledValues(t);
        inDeck.source.playbackRate.setValueAtTime(syncRate, t);
        inDeck.source.playbackRate.linearRampToValueAtTime(1, t + glide);
        if (inDeck.bassSource) {
          inDeck.bassSource.playbackRate.cancelScheduledValues(t);
          inDeck.bassSource.playbackRate.setValueAtTime(syncRate, t);
          inDeck.bassSource.playbackRate.linearRampToValueAtTime(1, t + glide);
        }
      }
      inDeck.nodes.filter.type = 'allpass';
      inDeck.nodes.filter.frequency.cancelScheduledValues(t);
      for (const path of [inDeck.nodes.filterDryGain, inDeck.nodes.filterHighpassGain, inDeck.nodes.filterLowpassGain]) {
        path.gain.cancelScheduledValues(t);
      }
      inDeck.nodes.filterDryGain.gain.setValueAtTime(1, t);
      inDeck.nodes.filterHighpassGain.gain.setValueAtTime(0, t);
      inDeck.nodes.filterLowpassGain.gain.setValueAtTime(0, t);
      inDeck.nodes.filterHighpass.frequency.cancelScheduledValues(t);
      inDeck.nodes.filterLowpass.frequency.cancelScheduledValues(t);
      inDeck.nodes.vocal.gain.cancelScheduledValues(t);
      inDeck.nodes.vocal.gain.setValueAtTime(1, t);
      inDeck.nodes.crossover.frequency.cancelScheduledValues(t);
      inDeck.nodes.crossover.frequency.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.bassLp.frequency.cancelScheduledValues(t);
      inDeck.nodes.bassLp.frequency.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.body.frequency.cancelScheduledValues(t);
      inDeck.nodes.body2.frequency.cancelScheduledValues(t);
      inDeck.nodes.body.frequency.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.body2.frequency.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.bass.gain.cancelScheduledValues(t);
      inDeck.nodes.bass.gain.setValueAtTime(1, t);
      for (const band of [inDeck.nodes.low, inDeck.nodes.mid, inDeck.nodes.high]) {
        band.gain.cancelScheduledValues(t);
        band.gain.setValueAtTime(0, t);
      }
      inDeck.nodes.gain.gain.cancelScheduledValues(t);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel, t);
      inDeck.gainValue = 1;
      inDeck.role = 'playing';
      inDeck.heardFromSec = this.getDeckPosition(inDeck);

      this.activeDeckId = inDeck.id;
      this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
      this.isTransitioning = false;
      this.activeTransition = null;
      this.activeTransitionLabel = null;
      this.callbacks.onTrackAdvanced(fromTrack.id, toTrack.id, tech);
      // Load and analyse the song after this one before it is needed
      const following = this.callbacks.getNextTransitionPlan(toTrack);
      if (following) {
        window.setTimeout(() => {
          // Transition completion can schedule pre-warm work just like playTrack;
          // do not let that timer cross a dispose/reinitialization boundary.
          if (generation !== this.generation || !this.deckA || !this.deckB) return;
          if (this.getActiveDeck().track?.id === toTrack.id) void this.ensureBuffer(following.nextTrack);
        }, 600);
      }

      this.emitSnapshot(true);
    };
    this.transitionTimer = window.setTimeout(finishTransition, swapIn * 1000 + 40);

    this.emitSnapshot(true);
  }

  /** Where the song now playing was entered, so its exit can be counted from there */
  public heardFrom(trackId: string): number | undefined {
    const deck = this.deckA && this.deckB ? this.getActiveDeck() : null;
    return deck?.track?.id === trackId ? deck.heardFromSec : undefined;
  }

  /** The mix now playing (or about to start), with seconds since its first beat */
  public getRunningMix() {
    if (!this.isTransitioning || !this.runningMix || !this.ctx) return null;
    return { ...this.runningMix, elapsedSec: this.ctx.currentTime - this.transitionStartCtx };
  }

  public getSnapshot(): EngineSnapshot {
    const active = this.deckA && this.deckB ? this.getActiveDeck() : null;
    const toSnap = (d: ActiveDeckState | null): DeckSnapshot => ({
      trackId: d?.track?.id ?? null,
      positionSec: this.getDeckPosition(d),
      durationSec: d?.buffer?.duration ?? d?.track?.duration ?? 0,
      isPlaying: Boolean(d?.isPlaying),
      isLooping: Boolean(d?.isLooping),
      loopBars: d?.loopBars ?? 4,
      playbackRate: d?.playbackRate ?? 1,
      gain: d?.gainValue ?? 0,
      role: d?.role ?? 'idle',
    });

    let countdownSec: number | null = null;
    let countdownBars: number | null = null;
    let fireAtSec: number | null = null;
    if (active?.track && active.buffer && this.isPlaying && !this.isTransitioning) {
      const next = this.callbacks.getNextTransitionPlan(active.track);
      if (next) {
        const planned = this.fireAtSec(active, next.plan.mixOutSec);
        const pos = this.getDeckPosition(active);
        fireAtSec = planned > pos + 0.3 ? planned : this.nextBlockSec(active, 0.6, 8);
        const rem = Math.max(0, fireAtSec - pos);
        countdownSec = rem;
        countdownBars = Math.ceil(rem / (240 / active.track.bpm));
      }
    }

    const transitionProgress =
      this.isTransitioning && this.ctx && this.transitionDurSec > 0
        ? Math.min(1, Math.max(0, (this.ctx.currentTime - this.transitionStartCtx) / this.transitionDurSec))
        : 0;

    return {
      isPlaying: this.isPlaying,
      isTransitioning: this.isTransitioning,
      activeTransition: this.activeTransition,
      activeTransitionLabel: this.activeTransitionLabel,
      transitionProgress,
      countdownSec,
      countdownBars,
      fireAtSec,
      activeDeck: this.activeDeckId,
      crossfader: this.crossfader,
      filterValue: this.filterValue,
      deckA: toSnap(this.deckA),
      deckB: toSnap(this.deckB),
      lastMoveBanner: this.lastMoveBanner,
      activePad: this.activePad,
      audioReady: Boolean(this.ctx),
      initializing: this.initializing,
      loadingLabel: this.loadingLabel,
    };
  }

  private emitSnapshot(force: boolean): void {
    if (force || this.callbacks) {
      this.callbacks.onSnapshot(this.getSnapshot());
    }
  }

  public dispose(): void {
    this.generation++;
    this.contextGeneration++;
    this.recorder?.cancel();
    this.stopLoopTicker();
    this.clearScheduledTimers();
    this.stopLoopSources();
    this.stopTransientSources();
    if (this.scrubSource) {
      try {
        this.scrubSource.stop();
      } catch {
        // Scrub source may already have ended.
      }
      try {
        this.scrubSource.disconnect();
      } catch {
        // Context may already have been closed.
      }
    }
    this.scrubSource = null;
    this.scrubGain?.disconnect();
    this.scrubGain = null;
    this.scrubFilter?.disconnect();
    this.scrubFilter = null;
    this.scrubFwdBuf = null;
    this.scrubRevBuf = null;
    if (this.bannerTimeout !== null) {
      window.clearTimeout(this.bannerTimeout);
      this.bannerTimeout = null;
    }
    for (const deck of [this.deckA, this.deckB]) {
      if (!deck) continue;
      this.stopDeckSource(deck);
      // Disconnect persistent deck resources explicitly before closing the
      // context; AudioContext closure remains the final safety net.
      for (const node of Object.values(deck.nodes)) {
        try {
          node.disconnect();
        } catch {
          // The node may already be disconnected or its context closed.
        }
      }
    }

    const sharedNodes: Array<AudioNode | null> = [
      this.liveFilter,
      this.liveFilterDry,
      this.liveFilterLowpass,
      this.liveFilterHighpass,
      this.liveFilterDryGain,
      this.liveFilterLowpassGain,
      this.liveFilterHighpassGain,
      this.liveFilterMix,
      this.delayNode,
      this.delayFeedback,
      this.delayFilter,
      this.reverbNode,
      this.reverbWet,
      this.compressor,
      this.masterGain,
    ];
    for (const node of sharedNodes) {
      try {
        node?.disconnect();
      } catch {
        // The node may already be disconnected or its context closed.
      }
    }

    const ctx = this.ctx;
    this.ctx = null;
    this.deckA = null;
    this.deckB = null;
    this.recorder = null;
    this.masterGain = null;
    this.compressor = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.delayFilter = null;
    this.reverbNode = null;
    this.reverbWet = null;
    this.liveFilter = null;
    this.liveFilterDry = null;
    this.liveFilterLowpass = null;
    this.liveFilterHighpass = null;
    this.liveFilterDryGain = null;
    this.liveFilterLowpassGain = null;
    this.liveFilterHighpassGain = null;
    this.liveFilterMix = null;
    this.filterValue = 0;
    this.bufferCache.clear();
    this.bufferLoads.clear();
    this.keyLocked = null;
    this.warmingId = null;
    this.runningMix = null;
    this.isPlaying = false;
    this.isTransitioning = false;
    this.preparing = false;
    this.initializing = false;
    this.loadingLabel = null;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
    this.activePad = null;
    this.chopperActive = false;
    this.chopperDeckId = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
  }
}
