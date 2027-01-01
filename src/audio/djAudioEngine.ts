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
import { loadAudioBlob, saveAudioBlob } from './audioStorage';
import { renderDemoTrack } from './demoSynth';
import { fitLocalBeat } from './alignment';
import { BLEND_TECHNIQUES, phraseBoundaries } from './transitionEngine';
import { keyLockedCopy } from './keyLock';

/** Decoded songs are large; phones run out of memory if all of them are kept */
const MAX_CACHED_SONGS = 3;
/** Schedule mixes this far ahead so they survive slow or background timers */
const LOOKAHEAD_SEC = 3;

interface DeckNodes {
  input: GainNode;
  /** Highpass at the bass split. Opens further when the kick is cut. */
  body: BiquadFilterNode;
  body2: BiquadFilterNode;
  /** One control for the frequency of both highpass stages */
  lowCut: ConstantSourceNode;
  /** Lowpass into the bass fader, so a bass swap is a real cut. */
  crossover: BiquadFilterNode;
  /** Second lowpass. Together with crossover this is a 4th-order bass split. */
  bassLp: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  /** Vocal and melody. Held at zero on the incoming deck until the handoff. */
  vocal: GainNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  /** Kick and bass only. Muting this is a real bass swap, not a shelf on the whole song. */
  bass: GainNode;
  delaySend: GainNode;
  reverbSend: GainNode;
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
  gainValue: number;
  role: 'playing' | 'incoming' | 'outgoing' | 'idle';
  scratchToken: number;
  /** Speed change over time: playbackRate until rampStart, then glides to rampRate by rampEnd */
  rampStartCtx: number;
  rampEndCtx: number;
  rampRate: number;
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
  // seeded noise: the room sounds the same every time, and tests repeat exactly
  let seed = 20261231;
  const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = noise() * env;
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
/** Web Audio reads Q of a lowpass or highpass in decibels. This is a plain (Butterworth) filter: no boost at the corner. */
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
  private liveFilter: BiquadFilterNode | null = null;

  private deckA: ActiveDeckState | null = null;
  private deckB: ActiveDeckState | null = null;
  private activeDeckId: 'A' | 'B' = 'A';

  private bufferCache = new Map<string, AudioBuffer>();
  /** The next song with its pitch corrected for the speed it will be mixed at (see keyLock.ts) */
  /** The playing level of each song, once matched to the song it was mixed with */
  private levels = new Map<string, number>();
  private levelOf(track: Track): number {
    return this.levels.get(track.id) ?? track.gainTrim ?? 1;
  }

  private keyLocked: { key: string; rate: number; buffer: AudioBuffer | null; ready: Promise<void> | null } | null = null;
  private callbacks: EngineCallbacks;
  private unplayable = new Set<string>();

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
  private wakeLock: { release: () => Promise<void> } | null = null;
  private initializing = false;
  private loadingLabel: string | null = null;
  private lastSnapshotTime = 0;
  private chopperTimer: number | null = null;

  // Virtual platter scrub state
  /** Extra loop players used during a mix */
  private loopSources: AudioBufferSourceNode[] = [];

  private scrubSource: AudioBufferSourceNode | null = null;
  private scrubGain: GainNode | null = null;
  private scrubFwdBuf: AudioBuffer | null = null;
  private scrubRevBuf: AudioBuffer | null = null;

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
  }

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master chain: Live tension filter -> Soft Compressor/Limiter -> Master Gain -> Output
    const liveFilter = ctx.createBiquadFilter();
    liveFilter.type = 'allpass';
    liveFilter.frequency.value = 1000;
    liveFilter.Q.value = 0.7;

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
    // only the low end is taken out of the repeats, so they stay clear without booming
    delayFilter.type = 'highpass';
    delayFilter.frequency.value = 250;
    delayFilter.Q.value = FLAT_Q;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.56;
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(liveFilter);

    // Shared Convolution Reverb FX bus
    const reverbNode = ctx.createConvolver();
    reverbNode.buffer = createReverbImpulse(ctx, 3, 2);
    const reverbHp = ctx.createBiquadFilter();
    reverbHp.type = 'highpass';
    reverbHp.frequency.value = 320;
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 2.8;
    reverbNode.connect(reverbHp);
    reverbHp.connect(reverbWet);
    reverbWet.connect(liveFilter);

    // Leave headroom so overlapping songs do not make the limiter pump
    const headroom = ctx.createGain();
    headroom.gain.value = 0.75;
    liveFilter.connect(headroom);
    headroom.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
    this.recorder = new MixRecorder(ctx, masterGain);

    this.liveFilter = liveFilter;
    this.compressor = compressor;
    this.masterGain = masterGain;
    this.delayNode = delayNode;
    this.delayFeedback = delayFeedback;
    this.delayFilter = delayFilter;
    this.reverbNode = reverbNode;
    this.reverbWet = reverbWet;

    this.deckA = this.createDeckState('A');
    this.deckB = this.createDeckState('B');
    return ctx;
  }

  private createDeckState(id: 'A' | 'B'): ActiveDeckState {
    const ctx = this.ctx!;
    /** The deck's one input. Every source (song, loop, tease) connects here, so none can miss the bass path. */
    const input = ctx.createGain();

    const body = ctx.createBiquadFilter();
    body.type = 'highpass';
    body.frequency.value = 0;
    body.Q.value = FLAT_Q;
    // two stages each side of the split (Linkwitz-Riley), so the two halves add back to the original
    const body2 = ctx.createBiquadFilter();
    body2.type = 'highpass';
    body2.frequency.value = 0;
    body2.Q.value = FLAT_Q;
    const lowCut = ctx.createConstantSource();
    lowCut.offset.value = BASS_HZ;
    lowCut.connect(body.frequency);
    lowCut.connect(body2.frequency);
    lowCut.start();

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
    mid.Q.value = 0.45;
    mid.gain.value = 0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 4600;
    high.gain.value = 0;

    const filter = ctx.createBiquadFilter();
    filter.type = 'allpass';
    filter.frequency.value = 1000;
    // idle (allpass) reads Q as a plain number and must be positive; filterSweep sets the sweep's own Q
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = id === 'A' ? 1 : 0;

    const bass = ctx.createGain();
    bass.gain.value = 1;
    // The sub is summed to mono. Club systems add the two channels there, and two stereo kicks cancel.
    const bassMono = ctx.createGain();
    bassMono.channelCount = 1;
    bassMono.channelCountMode = 'explicit';
    bassMono.channelInterpretation = 'speakers';
    const bassMerge = ctx.createChannelMerger(2);
    crossover.connect(bassLp);
    bassLp.connect(bassMono);
    bassMono.connect(bassMerge, 0, 0);
    bassMono.connect(bassMerge, 0, 1);
    bassMerge.connect(bass);

    const delaySend = ctx.createGain();
    delaySend.gain.value = 0;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0;

    input.connect(body);
    input.connect(crossover);
    body.connect(body2);
    body2.connect(mid);
    mid.connect(high);
    high.connect(vocal);
    vocal.connect(filter);
    bass.connect(filter);
    filter.connect(gain);
    gain.connect(this.liveFilter!);

    // Post-filter FX sends so echo/reverb tails persist cleanly when deck gain cuts!
    filter.connect(delaySend);
    delaySend.connect(this.delayNode!);
    filter.connect(reverbSend);
    reverbSend.connect(this.reverbNode!);

    return {
      id,
      nodes: { input, body, body2, lowCut, crossover, bassLp, mid, high, vocal, filter, gain, bass, delaySend, reverbSend },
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
      gainValue: id === 'A' ? 1 : 0,
      role: 'idle',
      scratchToken: 0,
      rampStartCtx: 0,
      rampEndCtx: 0,
      rampRate: 1,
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
      const loopOffset = ((raw - deck.startOffset) % loopLen + loopLen) % loopLen;
      return deck.startOffset + loopOffset;
    }
    return Math.min(deck.buffer.duration, Math.max(0, raw));
  }

  private playedSeconds(deck: ActiveDeckState, now: number): number {
    const t = Math.max(0, now - deck.startedAtCtx);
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
    if (deck.rampEndCtx <= deck.rampStartCtx || now <= deck.rampStartCtx) return deck.playbackRate;
    const x = Math.min(1, (now - deck.rampStartCtx) / (deck.rampEndCtx - deck.rampStartCtx));
    return deck.playbackRate + (deck.rampRate - deck.playbackRate) * x;
  }

  private resetDeckProcessing(deck: ActiveDeckState, targetGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    deck.nodes.vocal.gain.cancelScheduledValues(now);
    deck.nodes.vocal.gain.setValueAtTime(1, now);
    deck.nodes.crossover.frequency.cancelScheduledValues(now);
    deck.nodes.crossover.frequency.setValueAtTime(BASS_HZ, now);
    deck.nodes.bassLp.frequency.cancelScheduledValues(now);
    deck.nodes.bassLp.frequency.setValueAtTime(BASS_HZ, now);
    deck.nodes.bass.gain.cancelScheduledValues(now);
    deck.nodes.bass.gain.setValueAtTime(1, now);
    deck.nodes.mid.gain.cancelScheduledValues(now);
    deck.nodes.high.gain.cancelScheduledValues(now);
    deck.nodes.filter.type = 'allpass';
    deck.nodes.filter.frequency.cancelScheduledValues(now);
    deck.nodes.filter.Q.value = 0.7;
    deck.nodes.bass.gain.setValueAtTime(1, now);
    deck.nodes.lowCut.offset.cancelScheduledValues(now);
    deck.nodes.lowCut.offset.setValueAtTime(BASS_HZ, now);
    deck.nodes.mid.gain.setValueAtTime(0, now);
    deck.nodes.high.gain.setValueAtTime(0, now);
    deck.nodes.delaySend.gain.cancelScheduledValues(now);
    deck.nodes.delaySend.gain.setValueAtTime(0, now);
    deck.nodes.reverbSend.gain.cancelScheduledValues(now);
    deck.nodes.reverbSend.gain.setValueAtTime(0, now);
    deck.nodes.gain.gain.cancelScheduledValues(now);
    deck.nodes.gain.gain.setValueAtTime(targetGain, now);
    deck.gainValue = targetGain;
    deck.playbackRate = 1;
    deck.rampEndCtx = 0;
    deck.rampStartCtx = 0;
  }

  private stopDeckSource(deck: ActiveDeckState): void {
    if (deck.source) {
      try {
        deck.source.onended = null;
        deck.source.stop();
        deck.source.disconnect();
      } catch {
        // already stopped
      }
      deck.source = null;
    }
    if (deck.bassSource) {
      try {
        deck.bassSource.onended = null;
        deck.bassSource.stop();
        deck.bassSource.disconnect();
      } catch {
        // already stopped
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
    if (this.chopperTimer !== null) {
      window.clearInterval(this.chopperTimer);
      this.chopperTimer = null;
    }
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
  private async analyzeIfNeeded(track: Track, buffer: AudioBuffer): Promise<void> {
    if (track.analysisVersion === ANALYSIS_VERSION) return;
    const a = await measureSong(buffer);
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

  public async ensureBuffer(track: Track): Promise<AudioBuffer | null> {
    const ctx = this.ensureContext();
    const cached = this.bufferCache.get(track.id);
    if (cached) {
      await this.analyzeIfNeeded(track, cached).catch(() => undefined);
      return cached;
    }

    if (track.source === 'demo' && track.demoKey) {
      this.loadingLabel = `Synthesizing ${track.title}…`;
      this.emitSnapshot(true);
      await new Promise((r) => setTimeout(r, 12));
      const rendered = renderDemoTrack(ctx, track.demoKey);
      this.cacheBuffer(track.id, rendered.buffer);
      await this.analyzeIfNeeded(track, rendered.buffer).catch(() => undefined);
      this.callbacks.onTrackWaveformReady(track.id, rendered.peaks, rendered.duration);
      this.loadingLabel = null;
      return rendered.buffer;
    }

    const stored = await loadAudioBlob(track.id);
    if (!stored) return null;
    this.loadingLabel = `Decoding ${track.title}…`;
    this.emitSnapshot(true);
    try {
      const decoded = await ctx.decodeAudioData(stored);
      this.cacheBuffer(track.id, decoded);
      // a song that cannot be measured can still be played
      await this.analyzeIfNeeded(track, decoded).catch(() => undefined);
      this.loadingLabel = null;
      return decoded;
    } catch {
      this.loadingLabel = null;
      return null;
    }
  }

  /** Measures one song in the background without keeping it in memory */
  public async analyzeTrack(track: Track): Promise<string | null> {
    if (track.analysisVersion === ANALYSIS_VERSION) return null;
    try {
      // an offline context decodes without starting the phone's audio
      const offline = new OfflineAudioContext(2, 1, 44100) as unknown as AudioContext;
      let buffer = this.bufferCache.get(track.id);
      if (!buffer && track.source === 'demo' && track.demoKey) {
        const rendered = renderDemoTrack(offline, track.demoKey);
        buffer = rendered.buffer;
        this.callbacks.onTrackWaveformReady(track.id, rendered.peaks, rendered.duration);
      }
      if (!buffer) {
        const stored = await loadAudioBlob(track.id);
        if (!stored) return 'the saved file is missing, so add it again';
        buffer = await decodeSong(offline, stored);
      }
      await this.analyzeIfNeeded(track, buffer);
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
    const list = Array.from(files);
    const created: Track[] = [];
    const failed: string[] = [];

    for (const file of list) {
      this.loadingLabel = `Analyzing ${file.name}…`;
      this.emitSnapshot(true);
      await new Promise((r) => setTimeout(r, 30));
      try {
        const rawBuf = await file.arrayBuffer();
        const copyForDb = rawBuf.slice(0);
        const decoded = await decodeSong(ctx, rawBuf);
        const analysis = await measureSong(decoded);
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

        this.cacheBuffer(trackId, decoded);
        await saveAudioBlob(trackId, copyForDb, file.type || 'audio/mpeg');
        created.push(track);
      } catch {
        failed.push(file.name);
      }
    }

    this.loadingLabel = null;
    this.emitSnapshot(true);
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
    const job = { key, rate, buffer: null as AudioBuffer | null, ready: null as Promise<void> | null };
    this.keyLocked = job;
    job.ready = keyLockedCopy(this.ensureContext(), buffer, {
      entrySec: plan.mixInSec,
      rate,
      holdSec: (plan.bars * 240) / (active.track?.bpm ?? track.bpm) + 0.1,
      glideSec: (8 * 240) / track.bpm,
    }).then(
      (copy) => {
        job.buffer = copy;
      },
      (err) => console.warn('Key lock unavailable', err)
    );
  }

  public removeTrackCache(trackId: string): void {
    this.unplayable.delete(trackId);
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
    whenCtx?: number
  ): void {
    const ctx = this.ensureContext();
    this.stopDeckSource(deck);

    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.1, offsetSec));
    const startAt = whenCtx !== undefined ? Math.max(ctx.currentTime, whenCtx) : ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, startAt);
    if (loop) {
      const barSec = (60 / track.bpm) * 4;
      const loopEnd = Math.min(buffer.duration, safeOffset + barSec * loopBars);
      src.loop = true;
      src.loopStart = safeOffset;
      src.loopEnd = loopEnd;
    }
    // One playhead. The filters, not a second copy of the file, split the bass.
    src.connect(deck.nodes.input);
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
    deck.isPlaying = true;
    deck.isLooping = loop;
    deck.loopBars = loopBars;
  }

  private startLoopTicker(): void {
    if (this.rafId !== null) return;
    // setInterval keeps firing (more slowly) when the app is in the background
    this.rafId = window.setInterval(() => {
      this.recorder?.sample();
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
    void this.wakeLock?.release();
    this.wakeLock = null;
  }

  private async requestWakeLock(): Promise<void> {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        audioSession?: { type: string };
      };
      if (nav.audioSession) nav.audioSession.type = 'playback'; // iPhone: play with the silent switch on
      this.wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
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
    if (!this.deckA || !this.deckB) return;
    const other = this.getOtherDeck();
    this.stopDeckSource(other);
    this.resetDeckProcessing(other, 0);
    other.role = 'idle';
    this.isTransitioning = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
  }

  // ---------- CONSOLE TOOLS: every move that loops, echoes, sweeps, spins or brakes goes through these ----------

  /** Loops a stretch of a song through a whole deck (bass included) between two moments */
  private loopInto(deck: ActiveDeckState, buffer: AudioBuffer, fromSec: number, lengthSec: number, rate: number, t0: number, t1: number): void {
    const ctx = this.ctx!;
    if (t1 - t0 < 0.01) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.loop = true;
    src.loopStart = Math.max(0, fromSec);
    src.loopEnd = Math.min(buffer.duration, Math.max(0, fromSec) + lengthSec);
    // a few milliseconds of fade at each end, so a loop never clicks
    const edge = ctx.createGain();
    edge.gain.setValueAtTime(0, t0);
    edge.gain.linearRampToValueAtTime(1, t0 + 0.004);
    edge.gain.setValueAtTime(1, t1 - 0.004);
    edge.gain.linearRampToValueAtTime(0, t1);
    src.connect(edge);
    edge.connect(deck.nodes.input);
    src.start(t0, src.loopStart);
    src.stop(t1 + 0.01);
    this.loopSources.push(src);
  }

  /** Echo throw: what the deck plays between `from` and `to` repeats every `delaySec` until `until` */
  private throwEcho(deck: ActiveDeckState, e: { from: number; to: number; delaySec: number; feedback: number; until: number; level: number }): void {
    const time = this.delayNode!.delayTime;
    const back = this.delayFeedback!.gain;
    time.cancelScheduledValues(e.from);
    time.setValueAtTime(Math.min(1.5, e.delaySec), e.from);
    back.cancelScheduledValues(e.from);
    back.setValueAtTime(e.feedback, e.from);
    // held steady, then closed over the last two repeats
    back.setValueAtTime(e.feedback, Math.max(e.from, e.until - 2 * e.delaySec));
    back.linearRampToValueAtTime(0.05, e.until);
    const send = deck.nodes.delaySend.gain;
    send.cancelScheduledValues(e.from);
    send.setValueAtTime(0, e.from);
    send.linearRampToValueAtTime(e.level, e.from + 0.01);
    send.setValueAtTime(e.level, e.to);
    send.linearRampToValueAtTime(0, e.to + 0.02);
  }

  /** Filter knob: starts where nothing is heard, turns to `from` over half a second, then sweeps to `to` */
  private filterSweep(deck: ActiveDeckState, type: 'highpass' | 'lowpass', from: number, to: number, t0: number, t1: number): void {
    const open = type === 'highpass' ? 20 : 20000;
    const f = deck.nodes.filter.frequency;
    const at = this.ctx!.currentTime;
    deck.nodes.filter.type = type;
    deck.nodes.filter.Q.value = FLAT_Q;
    f.cancelScheduledValues(at);
    f.setValueAtTime(open, at);
    f.setValueAtTime(open, Math.max(at, t0));
    const ready = Math.max(at, t0) + Math.min(0.5, (t1 - t0) * 0.25);
    if (from !== open) f.exponentialRampToValueAtTime(from, ready);
    f.exponentialRampToValueAtTime(to, Math.max(ready + 0.05, t1));
  }

  /** Spinback: the record is thrown backwards from where it is, fast, and slows as it goes */
  private spinBack(buffer: AudioBuffer, fromSec: number, at: number, durSec: number, level: number): void {
    const ctx = this.ctx!;
    const fast = 3.2;
    const slow = 0.5;
    const used = (durSec * (slow - fast)) / Math.log(slow / fast);
    const start = Math.max(0, fromSec - used);
    const src = ctx.createBufferSource();
    src.buffer = createReversedSlice(ctx, buffer, start, Math.max(0.1, fromSec - start));
    src.playbackRate.setValueAtTime(fast, at);
    src.playbackRate.exponentialRampToValueAtTime(slow, at + durSec);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.005);
    g.gain.setValueAtTime(level, at + durSec * 0.75);
    g.gain.linearRampToValueAtTime(0, at + durSec);
    src.connect(g);
    g.connect(this.liveFilter!);
    src.start(at);
    src.stop(at + durSec + 0.02);
    this.loopSources.push(src);
  }

  /** Turntable brake: the deck slows from its speed to a stop between two moments */
  private brakeDeck(deck: ActiveDeckState, rate: number, t0: number, t1: number): void {
    for (const src of [deck.source, deck.bassSource]) {
      if (!src) continue;
      src.playbackRate.cancelScheduledValues(t0);
      src.playbackRate.setValueAtTime(rate, t0);
      src.playbackRate.exponentialRampToValueAtTime(0.05, t1);
    }
  }

  private stopLoopSources(): void {
    for (const src of this.loopSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      src.disconnect();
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
        if (this.getActiveDeck()?.track?.id === track.id) void this.ensureBuffer(nextInfo.nextTrack);
      }, 600);
    }

    this.startLoopTicker();
    this.emitSnapshot(true);
  }

  public pause(): void {
    if (!this.deckA || !this.deckB) return;
    const active = this.getActiveDeck();
    if (active.isPlaying) {
      active.startOffset = this.getDeckPosition(active);
      this.stopDeckSource(active);
    }
    this.abortTransition();
    this.isPlaying = false;
    this.initializing = false;
    this.loadingLabel = null;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
    this.stopLoopTicker();
    this.emitSnapshot(true);
  }

  public async togglePlay(fallbackTrack: Track | null): Promise<void> {
    if (this.isPlaying) {
      this.pause();
      return;
    }
    const active = this.getActiveDeck();
    if (active?.track && active.buffer) {
      const ctx = this.ensureContext();
      this.resetDeckProcessing(active, this.levelOf(active.track));
      active.role = 'playing';
      this.startDeckPlayback(active, active.buffer, active.track, active.startOffset, 1, false);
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
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer) return;
    this.seekActiveDeck(Math.max(0, active.track.dropSec - 0.05));
    this.triggerSubBoom(0.55);
    this.setBanner('Jumped straight to drop');
  }

  public toggleLoop(bars = 4): void {
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer || !this.isPlaying) return;
    const pos = this.getDeckPosition(active);
    const src = active.source;
    if (!src || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (active.isLooping && active.loopBars === bars) {
      src.loop = false;
      active.isLooping = false;
      this.activePad = null;
      this.setBanner('Loop released');
    } else {
      // starts on the beat just passed, as a console does with quantise on
      const beat = 60 / active.track.bpm;
      const grid = active.track.gridOffsetSec ?? 0;
      const from = Math.max(0, grid + Math.floor((pos - grid) / beat) * beat);
      src.loopStart = from;
      src.loopEnd = Math.min(active.buffer.duration, from + bars * 4 * beat);
      src.loop = true;
      active.isLooping = true;
      active.loopBars = bars;
      this.activePad = `loop-${bars}`;
      this.setBanner(`Locked ${bars}-bar groove loop`);
    }
    // the position counts from here, inside or outside the loop
    active.startOffset = active.isLooping ? src.loopStart : pos;
    active.startedAtCtx = now - (pos - active.startOffset) / active.playbackRate;
    active.rampStartCtx = 0;
    active.rampEndCtx = 0;
    this.emitSnapshot(true);
  }

  public setCrossfader(val: number): void {
    this.crossfader = Math.max(-1, Math.min(1, val));
    if (!this.ctx || !this.deckA || !this.deckB || this.isTransitioning) return;
    const angle = ((this.crossfader + 1) / 2) * (Math.PI / 2);
    const gA = Math.cos(angle) * (this.deckA.track ? this.levelOf(this.deckA.track) : 1);
    const gB = Math.sin(angle) * (this.deckB.track ? this.levelOf(this.deckB.track) : 1);
    const now = this.ctx.currentTime;
    this.deckA.nodes.gain.gain.setTargetAtTime(gA, now, 0.02);
    this.deckB.nodes.gain.gain.setTargetAtTime(gB, now, 0.02);
    this.deckA.gainValue = gA;
    this.deckB.gainValue = gB;
    this.emitSnapshot(false);
  }

  public setLiveFilter(val: number): void {
    this.filterValue = Math.max(-1, Math.min(1, val));
    if (!this.ctx || !this.liveFilter) return;
    const now = this.ctx.currentTime;
    if (Math.abs(this.filterValue) < 0.05) {
      this.liveFilter.type = 'allpass';
      this.liveFilter.frequency.setTargetAtTime(1000, now, 0.03);
      this.liveFilter.Q.value = 0.7;
    } else if (this.filterValue < 0) {
      // Low-pass darkening (left)
      const norm = Math.abs(this.filterValue);
      const freq = 220 + Math.pow(1 - norm, 2.4) * 14000;
      this.liveFilter.type = 'lowpass';
      this.liveFilter.frequency.setTargetAtTime(freq, now, 0.03);
      this.liveFilter.Q.value = 1.6 + norm * 3.5;
    } else {
      // High-pass tension build (right)
      const norm = this.filterValue;
      const freq = 90 + Math.pow(norm, 2.2) * 5200;
      this.liveFilter.type = 'highpass';
      this.liveFilter.frequency.setTargetAtTime(freq, now, 0.03);
      this.liveFilter.Q.value = 1.6 + norm * 4.2;
    }
    this.emitSnapshot(false);
  }

  // ---------- PROCEDURAL FX SYNTHESIZERS ----------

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
    osc.start(now);
    osc.stop(now + 1.1);
  }

  private triggerNoiseRiser(durSec: number, volume = 0.28, lead = 0): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const len = Math.max(1024, Math.floor(ctx.sampleRate * durSec));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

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
    g.connect(this.liveFilter);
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
        d[i] = (Math.random() * 2 - 1) * Math.pow(p, 2.8);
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
    for (let i = 0; i < noiseLen; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.032));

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
    lead = 0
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
        g.gain.linearRampToValueAtTime(gainPeak, ct + Math.min(0.006, sub * 0.15));
        g.gain.setValueAtTime(gainPeak, ct + sub * 0.68);
        g.gain.linearRampToValueAtTime(0.001, ct + sub * 0.94);
      }

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;

      src.connect(hp);
      hp.connect(g);
      g.connect(this.liveFilter!);
      src.start(t);
      src.stop(t + dur + 0.02);
    };

    let cursor = 0;
    for (let i = 0; i < 64 && cursor < durationSec - 0.03; i++) {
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

  // ---------- LIVE SEMI-AUTO FX PADS ----------

  public async triggerLiveFxPad(pad: 'echo_freeze' | 'fakeout_cut' | 'slip_roll' | 'stab' | 'chopper' | 'vinyl_brake_hold'): Promise<void> {
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer || !this.ctx || !this.isPlaying || this.isTransitioning) return;
    const level = this.levelOf(active.track);
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const beat = 60 / active.track.bpm;

    if (pad === 'echo_freeze') {
      this.activePad = 'echo_freeze';
      this.delayNode!.delayTime.setValueAtTime(beat * 0.75, now);
      this.delayFeedback!.gain.setValueAtTime(0.72, now);
      active.nodes.delaySend.gain.cancelScheduledValues(now);
      active.nodes.delaySend.gain.setValueAtTime(0.95, now);
      active.nodes.delaySend.gain.exponentialRampToValueAtTime(0.001, now + beat * 4);
      this.setBanner('Echo Freeze active');
      this.pendingTimers.push(
        window.setTimeout(() => {
          this.activePad = null;
          this.emitSnapshot(true);
        }, beat * 4000)
      );
    } else if (pad === 'fakeout_cut') {
      this.activePad = 'fakeout_cut';
      active.nodes.gain.gain.cancelScheduledValues(now);
      active.nodes.gain.gain.setValueAtTime(0.001, now);
      active.nodes.gain.gain.setValueAtTime(0.001, now + beat * 1.25);
      active.nodes.gain.gain.linearRampToValueAtTime(level, now + beat * 1.3);
      this.triggerSubBoom(0.85, beat * 1.25);
      this.setBanner('Fake-Out blackout → slam!');
      this.pendingTimers.push(
        window.setTimeout(() => {
          this.activePad = null;
          this.emitSnapshot(true);
        }, beat * 1600)
      );
    } else if (pad === 'slip_roll') {
      this.activePad = 'slip_roll';
      const pos = this.getDeckPosition(active);
      const slice = createForwardSlice(ctx, active.buffer, pos, beat * 0.5);
      const dur = beat * 2;
      let cursor = 0;
      while (cursor < dur) {
        const div = cursor < dur * 0.4 ? beat / 2 : cursor < dur * 0.75 ? beat / 4 : beat / 8;
        const src = ctx.createBufferSource();
        src.buffer = slice;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.9, now + cursor);
        g.gain.setValueAtTime(0.001, now + cursor + Math.min(div * 0.94, div));
        src.connect(g);
        g.connect(this.liveFilter!);
        src.start(now + cursor);
        src.stop(now + cursor + div);
        cursor += div;
      }
      active.nodes.gain.gain.setValueAtTime(0.001, now);
      active.nodes.gain.gain.setValueAtTime(level, now + dur);
      this.setBanner('Slip Roll 1/4 → 1/8 → 1/16');
      this.pendingTimers.push(
        window.setTimeout(() => {
          this.activePad = null;
          this.emitSnapshot(true);
        }, dur * 1000)
      );
    } else if (pad === 'stab') {
      this.activePad = 'stab';
      this.fireScratchPattern(active.buffer, Math.max(0, active.track.dropSec), active.track.bpm, 'stab', beat * 2);
      this.setBanner('Scratch Stab hit');
      this.pendingTimers.push(
        window.setTimeout(() => {
          this.activePad = null;
          this.emitSnapshot(true);
        }, 480)
      );
    } else if (pad === 'chopper') {
      if (this.chopperTimer !== null) {
        window.clearInterval(this.chopperTimer);
        this.chopperTimer = null;
        active.nodes.gain.gain.setValueAtTime(level, ctx.currentTime);
        this.activePad = null;
        this.setBanner('Chopper gate off');
      } else {
        this.activePad = 'chopper';
        let open = true;
        const stepMs = Math.max(55, (beat * 1000) / 4);
        this.chopperTimer = window.setInterval(() => {
          if (!this.ctx || !this.isPlaying) return;
          open = !open;
          active.nodes.gain.gain.setTargetAtTime(open ? level : 0.04, this.ctx.currentTime, 0.008);
        }, stepMs);
        this.setBanner('Trans Chopper 1/16 engaged');
      }
    } else if (pad === 'vinyl_brake_hold') {
      this.activePad = 'vinyl_brake_hold';
      if (active.source) {
        active.source.playbackRate.cancelScheduledValues(now);
        active.source.playbackRate.setValueAtTime(1, now);
        active.source.playbackRate.exponentialRampToValueAtTime(0.08, now + 0.65);
        active.source.playbackRate.exponentialRampToValueAtTime(1, now + 1.1);
        if (active.bassSource) {
          active.bassSource.playbackRate.cancelScheduledValues(now);
          active.bassSource.playbackRate.setValueAtTime(1, now);
          active.bassSource.playbackRate.exponentialRampToValueAtTime(0.08, now + 0.65);
          active.bassSource.playbackRate.exponentialRampToValueAtTime(1, now + 1.1);
        }
      }
      // a slowing platter covers less of the song: move the position back by what was lost
      const covered = (sec: number, a: number, b: number) => (sec * (b - a)) / Math.log(b / a);
      active.startedAtCtx += 1.1 - covered(0.65, 1, 0.08) - covered(0.45, 0.08, 1);
      this.setBanner('Turntable brake dip');
      this.pendingTimers.push(
        window.setTimeout(() => {
          this.activePad = null;
          this.emitSnapshot(true);
        }, 1150)
      );
    }
    this.emitSnapshot(true);
  }

  // ---------- INTERACTIVE THUMB-SCRUB VIRTUAL SCRATCH PLATTER ----------

  public startScrub(): void {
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
        this.scrubSource.disconnect();
      } catch {
        // ignore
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

    src.connect(bp);
    bp.connect(g);
    g.connect(this.liveFilter);
    src.start(now);
    src.stop(now + 0.15);

    this.scrubSource = src;
    this.scrubGain = g;
  }

  public endScrub(): void {
    const active = this.getActiveDeck();
    if (this.ctx && active && this.isPlaying) {
      active.nodes.gain.gain.setTargetAtTime(active.track ? this.levelOf(active.track) : 1, this.ctx.currentTime, 0.03);
    }
    if (this.scrubGain && this.ctx) {
      this.scrubGain.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.02);
    }
    this.scrubSource = null;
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

  /** True for a song whose file could not be read; the queue passes over it */
  public isUnplayable(trackId: string): boolean {
    return this.unplayable.has(trackId);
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
        const title = next.nextTrack.title;
        void this.ensureBuffer(next.nextTrack)
          .then((buffer) => {
            if (buffer) return;
            // leave it out from now on, so the song after it is mixed instead of reading this one for ever
            this.unplayable.add(id);
            this.setBanner(`Skipped ${title} (cannot be read)`);
          })
          .finally(() => {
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
    try {
      await this.runTransition(toTrack, plan, mixAtSec);
    } catch (err) {
      console.warn('Mix failed', err);
      this.recoverFromFailedMix(toTrack);
    }
  }

  /** Leaves the current song playing untouched after a mix could not be set up */
  private recoverFromFailedMix(toTrack: Track): void {
    const active = this.getActiveDeck();
    const pos = this.getDeckPosition(active);
    this.abortTransition();
    if (this.isPlaying && active.track && active.buffer) {
      this.resetDeckProcessing(active, this.levelOf(active.track));
      active.role = 'playing';
      this.startDeckPlayback(active, active.buffer, active.track, pos, 1, false);
    }
    this.setBanner(`Could not mix into ${toTrack.title}`);
    this.emitSnapshot(true);
  }

  private async runTransition(toTrack: Track, plan: TransitionPlan, mixAtSec?: number): Promise<void> {
    const ctx = this.ensureContext();
    let outDeck = this.getActiveDeck();
    let inDeck = this.getOtherDeck();
    if (!outDeck.track || !outDeck.buffer) {
      await this.playTrack(toTrack, toTrack.cueInSec);
      return;
    }
    if (
      outDeck.track.id === toTrack.id ||
      outDeck.track.title.trim().toLowerCase() === toTrack.title.trim().toLowerCase()
    ) {
      return;
    }

    this.preparing = true;
    const generation = this.generation;
    // true when this mix has to be given up; a newer action owns `preparing` if the generation moved on
    const givenUp = () => {
      if (generation !== this.generation) return true;
      if (this.isPlaying) return false;
      this.preparing = false;
      return true;
    };
    const inBuf = await this.ensureBuffer(toTrack);
    if (givenUp()) return;
    // The copy that keeps the next song in key may not be made yet. Wait a moment for it (automatic mixes
    // are started a few seconds early, so this does not make them late).
    if (inBuf && this.getActiveDeck().track) {
      this.prepareKeyLock(this.getActiveDeck(), toTrack, plan, inBuf);
      const job = this.keyLocked;
      if (job?.ready && !job.buffer && job.key.startsWith(`${toTrack.id} `)) {
        await Promise.race([job.ready, new Promise((r) => window.setTimeout(r, 2500))]);
        if (givenUp()) return;
      }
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
    const lockedBuf =
      overlaps && job?.buffer && job.key.startsWith(`${toTrack.id} `) && Math.abs(job.rate - syncRate) < 0.012 ? job.buffer : null;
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
    // default echo time; a move that uses the echo sets its own (see throwEcho)
    this.delayNode!.delayTime.setValueAtTime(Math.min(1.5, beatSec * 0.75), now);
    this.delayFeedback!.gain.cancelScheduledValues(ctxNow);
    this.delayFeedback!.gain.setValueAtTime(0.2, now);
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
      deck.nodes.lowCut.offset.setValueAtTime(BASS_HZ, a);
      deck.nodes.lowCut.offset.exponentialRampToValueAtTime(240, b);
    };
    const kickBack = (deck: ActiveDeckState, t: number) => {
      deck.nodes.lowCut.offset.setValueAtTime(BASS_HZ, t);
    };
    // Total length of the move; blends end at rawDur
    let endAfter = rawDur;

    /** Keeps the old song at full level until the mix begins, and drops any ramp left by the previous join */
    const holdOut = () => {
      outDeck.nodes.gain.gain.cancelScheduledValues(ctxNow);
      outDeck.nodes.bass.gain.cancelScheduledValues(ctxNow);
      outDeck.nodes.vocal.gain.cancelScheduledValues(ctxNow);
      outDeck.nodes.lowCut.offset.cancelScheduledValues(ctxNow);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now);
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.vocal.gain.setValueAtTime(1, now);
      outDeck.nodes.lowCut.offset.setValueAtTime(BASS_HZ, now);
    };
    /** Brings the new song in at full level on a given moment */
    const landAt = (when: number) => {
      this.startDeckPlayback(inDeck, inBuf, toTrack, releaseSec, 1, false, 4, when);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel, when);
    };
    /** The next song rides up under the old one and has the channel on the swap; the old one is then ridden down */
    const takeOver = (swap: number) => {
      const rise = Math.min(now + barSec, swap - beatSec);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.7, Math.max(now + beatSec, rise));
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, swap);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * 0.55, (swap + hitCtx) / 2);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, Math.max(swap + beatSec * 2, hitCtx));
    };
    /** A long fade: the next song is well up after a quarter of the way, the old one holds until half */
    const crossFade = (swap: number) => {
      inDeck.nodes.gain.gain.cancelScheduledValues(now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.7, now + rawDur * 0.25);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now + rawDur * 0.5);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * 0.55, swap);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, swap + beatSec * 4);
    };
    /** Starts the new song silently, speed-matched, under the old one */
    const startUnder = () => {
      this.startDeckPlayback(inDeck, inPlayBuf, toTrack, inPlayAt, inPlayRate, false, 4, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
    };
    const sweep = (deck: ActiveDeckState, type: 'highpass' | 'lowpass', from: number, to: number, t0: number, t1: number) =>
      this.filterSweep(deck, type, from, to, t0, t1);
    /** The last bar of drums of the old song, looped and shortened towards `to`: 4 beats, then 2 for a bar,
     *  1 for two beats and 1/2 for the last two */
    const tightenLoop = (from: number, to: number) => {
      const beat = outBeat.periodSec; // song time
      const loopFrom = drumStart(fromTrack, startPos, beat);
      const marks: [number, number][] = [[from, 4]];
      for (const [beatsBefore, length] of [[8, 2], [4, 1], [2, 0.5]] as const) {
        const at = to - beatsBefore * beatSec;
        if (at > from + 0.01) marks.push([at, length]);
      }
      marks.forEach(([at, length], i) =>
        this.loopInto(outDeck, outBuffer, loopFrom, length * beat, outRate, at, marks[i + 1]?.[0] ?? to)
      );
      // the original playback stops as the loops take over
      outDeck.source?.stop(from);
      outDeck.bassSource?.stop(from);
    };
    holdOut();

    if (tech === 'scratch_cut') {
      releaseSec = transientAt(inBuf, entrySec);
      const last = Math.min(rawDur, beatSec * 4);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - last);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * 0.55, hitCtx - last + beatSec * 0.25);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel * 0.55, hitCtx - beatSec * 0.5);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      this.fireScratchPattern(inBuf, releaseSec, fromTrack.bpm, plan.scratchPattern, last - 0.04, lead + rawDur - last);
      landAt(hitCtx);
    } else if (tech === 'backspin') {
      const spin = Math.min(rawDur, beatSec * 2);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx - spin);
      this.spinBack(outBuffer, startPos + (rawDur - spin) * outRate, hitCtx - spin, spin, outLevel);
      landAt(hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.85, lead + hitPoint);
    } else if (tech === 'slip_roll') {
      // The last bar: a drum hit repeats INSTEAD of the song (slip mode), faster each time, then the 1.
      const rollFrom = Math.max(now, hitCtx - beatSec * 4);
      const slice = createForwardSlice(ctx, outBuffer, drumStart(fromTrack, startPos, outBeat.periodSec), outBeat.periodSec);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, rollFrom);
      let cursor = rollFrom;
      while (cursor < hitCtx - 0.02) {
        const left = hitCtx - cursor;
        const div = left > beatSec * 2.01 ? beatSec / 2 : left > beatSec * 1.01 ? beatSec / 4 : beatSec / 8;
        const len = Math.min(div, left);
        const src = ctx.createBufferSource();
        src.buffer = slice;
        src.playbackRate.value = outRate;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, cursor);
        g.gain.linearRampToValueAtTime(outLevel, cursor + 0.003);
        g.gain.setValueAtTime(outLevel, cursor + len - 0.006);
        g.gain.linearRampToValueAtTime(0, cursor + len - 0.001);
        src.connect(g);
        g.connect(this.liveFilter!);
        src.start(cursor);
        src.stop(cursor + len);
        cursor += div;
      }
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
      tightenLoop(Math.max(now, hitCtx - barSec * 4), hitCtx);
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
      this.loopInto(inDeck, inBuf, entrySec, loopSec, syncRate, now, half);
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
      tease.connect(inDeck.nodes.input);
      tease.start(now, entrySec);
      tease.stop(now + beatSec * 4 + 0.05);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now + beatSec * 4);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.03);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx + 0.02);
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
      // A cut on the 1: a few milliseconds of fade each side so it does not click
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.02);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx + 0.01);
      landAt(hitCtx);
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
      outDeck.nodes.reverbSend.gain.setValueAtTime(0.3, now);
      outDeck.nodes.reverbSend.gain.linearRampToValueAtTime(1, hitCtx - beatSec);
      outDeck.nodes.reverbSend.gain.setValueAtTime(0.0001, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - beatSec);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      landAt(hitCtx);
    } else if (tech === 'dub_brake' || tech === 'vinyl_brake') {
      // the song plays on; the platter stops over the last bar
      const stop = Math.max(now, hitCtx - barSec);
      if (tech === 'dub_brake') {
        // the last full-speed beat is thrown into the echo, which carries on over the next song's first bar
        this.throwEcho(outDeck, { from: Math.max(ctxNow, stop - beatSec), to: stop, delaySec: beatSec * 0.75, feedback: 0.65, until: hitCtx + barSec, level: 1 });
        endAfter = rawDur + barSec;
      }
      this.brakeDeck(outDeck, outRate, stop, hitCtx);
      sweep(outDeck, 'lowpass', 20000, 700, stop, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.05);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      landAt(hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.82, lead + hitPoint);
    } else if (tech === 'echo_out') {
      // The old song's last beat is thrown into the echo, which rings out over the next song's first bars.
      // One repeat per beat of the NEXT song, so the repeats land on its beats.
      const newBeat = 60 / toTrack.bpm;
      const throwAt = Math.max(ctxNow, now - beatSec);
      const tail = newBeat * 8;
      this.startDeckPlayback(inDeck, inBuf, toTrack, releaseSec, 1, false, 4, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.bass.gain.setValueAtTime(1, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.6, now + 0.04);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, now + newBeat * 4);
      this.throwEcho(outDeck, { from: throwAt, to: throwAt + beatSec, delaySec: newBeat, feedback: 0.68, until: now + tail, level: 1.2 });
      outDeck.nodes.bass.gain.setValueAtTime(1, now);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.0001, now + newBeat * 0.35);
      cutKick(outDeck, now, now + newBeat * 0.35);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, now);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, now + newBeat * 0.5);
      endAfter = tail;
    } else if (tech === 'double_drop') {
      startUnder();
      inDeck.nodes.bass.gain.setValueAtTime(0.0158, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.85, now + Math.min(barSec, rawDur / 4));
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, now + rawDur / 2);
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
      const filtering = tech === 'filter_blend';
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * (clash ? 0.4 : filtering ? 0.95 : 0.75), (Math.max(now, downFrom) + hand) / 2);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(outLevel * (clash ? 0.15 : filtering ? 0.75 : 0.4), hand);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, gone);
      // the new kick is held back until the swap; the hats and snare are heard from the start
      inDeck.nodes.lowCut.offset.cancelScheduledValues(now);
      const held = clash ? 600 : 200;
      inDeck.nodes.lowCut.offset.setValueAtTime(held, now);
      inDeck.nodes.lowCut.offset.setValueAtTime(held, Math.max(now, swap - barSec));
      inDeck.nodes.lowCut.offset.exponentialRampToValueAtTime(BASS_HZ, swap);
      // EQ: the new song's mids open gradually, the old song's close after the swap
      inDeck.nodes.high.gain.setValueAtTime(clash ? 3 : 2, now);
      inDeck.nodes.high.gain.linearRampToValueAtTime(0, hand);
      // (keys that clash keep the new notes low until the swap)
      // if both songs might sing, or the keys clash, the new song's middle (where voices are) stays low until the 1
      const mid = clash ? -18 : (plan.vocalClashBars ?? 0) > 0 ? -14 : -4;
      inDeck.nodes.mid.gain.setValueAtTime(mid, now);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(mid < -4 ? mid : -1, swap);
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
      if (tech === 'filter_blend') sweep(outDeck, 'highpass', 150, 3000, downFrom, gone);
      try {
        outDeck.source?.stop(gone + 0.05);
      } catch {
        // already stopping
      }
    } else if (tech === 'long_eq_blend') {
      // Band by band: the next song's highs first, then the middles change hands, then the bass, then the old highs go
      startUnder();
      const at = (share: number) => now + Math.round((bars * share * 4)) * beatSec;
      const [highsIn, midsChange, bassChange] = [at(0.25), at(0.5), at(0.75)];
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, highsIn);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, bassChange);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      inDeck.nodes.mid.gain.setValueAtTime(-20, now);
      inDeck.nodes.mid.gain.setValueAtTime(-20, highsIn);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(0, midsChange);
      outDeck.nodes.mid.gain.setValueAtTime(0, highsIn);
      outDeck.nodes.mid.gain.linearRampToValueAtTime(-20, midsChange);
      inDeck.nodes.bass.gain.setValueAtTime(0.005, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.005, bassChange - beatSec * 0.5);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, bassChange);
      outDeck.nodes.bass.gain.setValueAtTime(1, bassChange - beatSec * 0.5);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.005, bassChange);
      cutKick(outDeck, bassChange - beatSec * 0.5, bassChange);
      outDeck.nodes.high.gain.setValueAtTime(0, bassChange);
      outDeck.nodes.high.gain.linearRampToValueAtTime(-18, hitCtx);
    } else if (tech === 'harmonic_fade') {
      // Same key: the old melody leads until the phrase, then the new one. Bass swaps on that 1.
      startUnder();
      const swap = Math.min(hitCtx - beatSec, now + Math.max(1, Math.round((rawDur * 0.5) / barSec)) * barSec);
      takeOver(swap);
      inDeck.nodes.mid.gain.setValueAtTime(-9, now);
      inDeck.nodes.mid.gain.setValueAtTime(-9, swap - beatSec);
      inDeck.nodes.mid.gain.linearRampToValueAtTime(0, swap + beatSec);
      outDeck.nodes.mid.gain.setValueAtTime(0, swap - beatSec);
      outDeck.nodes.mid.gain.linearRampToValueAtTime(-12, swap + beatSec);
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
      // one crossfade over the phrase; the bass changes hands on the 1 half way
      crossFade(swap);
      const half = now + Math.round(bars / 2) * barSec;
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, half - beatSec * 0.5);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, half);
      outDeck.nodes.bass.gain.setValueAtTime(1, half - beatSec * 0.5);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, half);
      endAfter = rawDur + beatSec * 4;
    } else if (tech === 'breakdown_swap') {
      // Makes its own breakdown: the old bass leaves a quarter of the way in, and no bass at all
      // plays until the new one lands on the 1
      startUnder();
      const swap = hitCtx;
      const drop = now + Math.max(1, Math.round(bars / 4)) * barSec;
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - 0.02);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, drop - beatSec);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, drop);
      cutKick(outDeck, drop - beatSec, drop);
      crossFade(swap);
      endAfter = rawDur + beatSec * 4;
    } else if (tech === 'loop_roll') {
      // the old song loops on its drums, shorter towards the 1
      tightenLoop(now, hitCtx);
      startUnder();
      const swap = hitCtx;
      crossFade(swap);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - beatSec);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.bass.gain.setValueAtTime(1, swap - beatSec);
      outDeck.nodes.bass.gain.linearRampToValueAtTime(0.01, swap);
      endAfter = rawDur + beatSec * 4;
    } else {
      // harmonic_fade / loop_bridge
      if (tech === 'loop_bridge') {
        // the old song holds on one bar of drums while the next one arrives
        this.loopInto(outDeck, outBuffer, drumStart(fromTrack, startPos, outBeat.periodSec), 4 * outBeat.periodSec, outRate, now, hitCtx);
        outDeck.source?.stop(now);
      }
      startUnder();
      const swap = Math.min(hitCtx - beatSec, now + Math.max(1, Math.round((rawDur * 0.5) / barSec)) * barSec);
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

    outDeck.nodes.gain.gain.setTargetAtTime(0, now + endAfter, 0.01);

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

    const endsAt = this.transitionStartCtx + endAfter;
    const swapIn = Math.max(0.05, endsAt - ctx.currentTime);
    this.transitionDurSec = endAfter;
    const finish = () => {
      // A phone call or another app stops the audio clock while this timer keeps running.
      // The mix is over only when the audio says so.
      if (ctx.currentTime < endsAt - 0.05) {
        this.transitionTimer = window.setTimeout(finish, Math.max(100, (endsAt - ctx.currentTime) * 1000));
        return;
      }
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
      inDeck.nodes.filter.Q.value = 0.7;
      inDeck.nodes.filter.frequency.cancelScheduledValues(t);
      inDeck.nodes.vocal.gain.cancelScheduledValues(t);
      inDeck.nodes.vocal.gain.setValueAtTime(1, t);
      inDeck.nodes.crossover.frequency.cancelScheduledValues(t);
      inDeck.nodes.crossover.frequency.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.bassLp.frequency.cancelScheduledValues(t);
      inDeck.nodes.bassLp.frequency.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.lowCut.offset.cancelScheduledValues(t);
      inDeck.nodes.lowCut.offset.setValueAtTime(BASS_HZ, t);
      inDeck.nodes.bass.gain.cancelScheduledValues(t);
      inDeck.nodes.bass.gain.setValueAtTime(1, t);
      for (const band of [inDeck.nodes.mid, inDeck.nodes.high]) {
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
          if (this.getActiveDeck()?.track?.id === toTrack.id) void this.ensureBuffer(following.nextTrack);
        }, 600);
      }

      this.emitSnapshot(true);
    };
    this.transitionTimer = window.setTimeout(finish, swapIn * 1000 + 40);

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
    this.stopLoopTicker();
    this.clearScheduledTimers();
    this.stopLoopSources();
    if (this.deckA) this.stopDeckSource(this.deckA);
    if (this.deckB) this.stopDeckSource(this.deckB);
    if (this.ctx) {
      // an offline (test) context has nothing to close
      if (this.ctx.state !== 'closed') void this.ctx.close?.()?.catch(() => undefined);
      this.ctx = null;
    }
  }
}
