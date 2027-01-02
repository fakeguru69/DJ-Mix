import { TECHNIQUES } from '../data/djCatalog';
import type {
  EchoDivision,
  LoopRollRate,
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
import { awaitKeyLockReady, buildKeyLockCacheKey } from './keyLockSchedule.js';
import { buildLoopRollCycleEnvelope, buildLoopRollSchedule, resolveLoopRollAbortDecision, preserveLoopRollOriginalSource, isLoopRollRate, resolveLoopRollSubdivisionSec } from './loopRollSchedule.js';
import { resolveEchoOutSchedule } from './echoOutSchedule.js';
import { resolveChopperModulation } from './chopperModulation.js';
import { isEchoDivision, resolveEchoDelaySeconds, resolveEchoFeedback } from './echoDivision.js';
import { formatLoopLength, isSupportedLoopLength, resolveLoopWindow } from './loopLength.js';
import { buildMasterPeakGuardCurve, MASTER_OUTPUT_CONFIG } from './masterOutput.js';
import { createKeyLockFailure, isKeyLockRetryBlocked } from './keyLockRetry.js';
import { isCurrentWakeLockRequest } from './wakeLockSchedule.js';
import { measureChannelLoudness } from './channelLoudness.js';
import { scheduleAudioClockTask } from './audioClockSchedule.js';

/** Decoded songs are large; phones run out of memory if all of them are kept */
const MAX_CACHED_SONGS = 3;
/** Schedule mixes this far ahead so they survive slow or background timers */
const LOOKAHEAD_SEC = 3;
/** Maximum wait before falling back to pitch-shifted playback for this transition. */
const KEY_LOCK_READY_TIMEOUT_MS = 2500;

interface DeckNodes {
  low: BiquadFilterNode;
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
  /** Always-connected parallel sweep paths; gain automation selects one without changing node type. */
  sweepHighpass: BiquadFilterNode;
  sweepLowpass: BiquadFilterNode;
  sweepDryGain: GainNode;
  sweepHighGain: GainNode;
  sweepLowGain: GainNode;
  gain: GainNode;
  /** Independent equal-power crossfader stage; never shares programme/transition gain automation. */
  crossfaderGain: GainNode;
  /** Audio-clock modulation gate, isolated from deck level automation. */
  chopperGate: GainNode;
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
  /** Piecewise-linear rate curve used by the manual turntable brake; keeps the playhead on the audible source. */
  rateCurve: { startCtx: number; segments: Array<{ durationSec: number; from: number; to: number }> } | null;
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
  /** Called once per track when its audio is missing or cannot be decoded. */
  onTrackUnavailable?: (trackId: string, reason: string) => void;
}

function createReverbImpulse(ctx: AudioContext, seconds = 2.6, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, len, rate);
  // Fixed-seed xorshift noise makes the synthetic room response reproducible
  // across reloads and test runs while retaining independent stereo sequences.
  let state = 0x6d2b79f5;
  const nextNoise = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = nextNoise() * env;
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

/** Short-window level estimate used for transition gain matching; all channels contribute equally. */
function loudness(buffer: AudioBuffer, fromSec: number, toSec: number): number {
  return measureChannelLoudness(buffer, fromSec, toSec);
}
// Web Audio defines lowpass/highpass Q in dB, not as a linear quality factor.
// -3.0103 dB gives the Butterworth section magnitude 1/sqrt(2) at cutoff.
const FLAT_Q = 20 * Math.log10(Math.SQRT1_2);

/** The loudest sample near a cue, which is where a scratch has to grab. */
/** Pause, seek and cancel stop their sources at once. The master path is delayed by this many
 *  frames so the gate after the delay can fade out before that stop reaches the output. */
const TRANSPORT_LOOKAHEAD_FRAMES = 384;
const TRANSPORT_FADE_SEC = 0.005;
/** Extra time the gate stays shut after the look-ahead, for a restart that lands one render block late. */
const TRANSPORT_HOLD_SEC = 0.003;
const DELAY_FEEDBACK_NEUTRAL = 0.56;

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
  private echoDivision: EchoDivision = '1/8D';
  private echoFeedback = 0.62;
  private loopRollRate: LoopRollRate = '1/8';
  private delayFeedback: GainNode | null = null;
  private delayFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private liveFilter: BiquadFilterNode | null = null;
  /** Nodes in the shared output/FX graph, disconnected as one owned resource group. */
  private outputGraphNodes: AudioNode[] = [];
  /** Short one-shot sources must be stopped explicitly before AudioContext.close(). */
  private transientSources = new Set<AudioScheduledSourceNode>();
  private transientNodes = new Set<AudioNode>();
  private transportGate: GainNode | null = null;
  private transportClosed = false;
  private delayReturn: GainNode | null = null;

  /** Fade the master out. Sound already inside the look-ahead delay is what gets faded. */
  private closeTransport(): void {
    if (!this.transportGate || !this.ctx) return;
    const now = this.ctx.currentTime;
    const gain = this.transportGate.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + TRANSPORT_FADE_SEC);
    this.transportClosed = true;
  }

  /** Fade back in once a source started now has come through the look-ahead delay. */
  private openTransport(): void {
    if (!this.transportClosed || !this.transportGate || !this.ctx) return;
    const at = this.ctx.currentTime + TRANSPORT_LOOKAHEAD_FRAMES / this.ctx.sampleRate + TRANSPORT_HOLD_SEC;
    this.transportGate.gain.setValueAtTime(0, at);
    this.transportGate.gain.linearRampToValueAtTime(1, at + TRANSPORT_FADE_SEC);
    this.transportClosed = false;
  }

  /** Drop echoes still circulating in the shared delay, then reopen its return once they are gone. */
  private flushEcho(): void {
    if (!this.delayNode || !this.delayFeedback || !this.delayReturn || !this.ctx) return;
    const now = this.ctx.currentTime;
    const until = now + this.delayNode.delayTime.value + 0.1;
    const feedback = this.delayFeedback.gain;
    feedback.cancelScheduledValues(now);
    feedback.setValueAtTime(0, now);
    feedback.setValueAtTime(DELAY_FEEDBACK_NEUTRAL, until);
    const wet = this.delayReturn.gain;
    wet.cancelScheduledValues(now);
    wet.setValueAtTime(wet.value, now);
    wet.linearRampToValueAtTime(0, now + TRANSPORT_FADE_SEC);
    wet.setValueAtTime(0, until);
    wet.linearRampToValueAtTime(1, until + TRANSPORT_FADE_SEC);
  }

  private openEcho(): void {
    if (!this.delayReturn || !this.ctx) return;
    this.delayReturn.gain.cancelScheduledValues(this.ctx.currentTime);
    this.delayReturn.gain.setValueAtTime(1, this.ctx.currentTime);
  }

  /** Stop every owned one-shot source and release its private processing nodes. */
  private stopTransientSources(): void {
    for (const source of this.transientSources) {
      source.onended = null;
      try { source.stop(); } catch { /* already stopped or ended */ }
      try { source.disconnect(); } catch { /* already disconnected */ }
    }
    this.transientSources.clear();
    for (const node of this.transientNodes) {
      try { node.disconnect(); } catch { /* already disconnected */ }
    }
    this.transientNodes.clear();
  }

  /** Own short-lived FX sources until they end or the engine is disposed. */
  private trackTransient(source: AudioScheduledSourceNode, nodes: AudioNode[] = []): void {
    this.transientSources.add(source);
    for (const node of nodes) this.transientNodes.add(node);
    source.onended = () => {
      this.transientSources.delete(source);
      try { source.disconnect(); } catch { /* already disconnected */ }
      for (const node of nodes) {
        this.transientNodes.delete(node);
        try { node.disconnect(); } catch { /* already disconnected */ }
      }
    };
  }

  private deckA: ActiveDeckState | null = null;
  private deckB: ActiveDeckState | null = null;
  private activeDeckId: 'A' | 'B' = 'A';

  private bufferCache = new Map<string, AudioBuffer>();
  /** A bad/missing file is not retried on every 60 ms auto-mix tick. */
  private unavailableBufferIds = new Set<string>();
  /** The next song with its pitch corrected for the speed it will be mixed at (see keyLock.ts) */
  /** The playing level of each song, once matched to the song it was mixed with */
  private levels = new Map<string, number>();
  private levelOf(track: Track): number {
    return this.levels.get(track.id) ?? track.gainTrim ?? 1;
  }

  private keyLocked: { key: string; trackId: string; rate: number; buffer: AudioBuffer | null; promise: Promise<AudioBuffer> | null; controller: AbortController } | null = null;
  private keyLockFailure: { key: string; trackId: string; retryAt: number } | null = null;

  /** Invalidate a render and prevent a late offline result from being retained. */
  private clearKeyLockJob(): void {
    this.keyLocked?.controller.abort();
    this.keyLocked = null;
  }
  private callbacks: EngineCallbacks;
  /** Optional AudioContext factory for deterministic browser lifecycle verification. */
  private readonly audioContextFactory: () => AudioContext;

  private rafId: number | null = null;
  private isPlaying = false;
  private isTransitioning = false;
  private activeTransition: TransitionTechnique | null = null;
  private activeTransitionLabel: string | null = null;
  private transitionStartCtx = 0;
  private transitionDurSec = 0;
  private transitionTimer: { cancel: () => void } | null = null;
  private pendingTimers: number[] = [];
  /** Restore the active deck's pre-transition loop state if a loop technique is aborted. */
  private transitionLoopRestore: {
    source: AudioBufferSourceNode;
    loop: boolean;
    loopStart: number;
    loopEnd: number;
  } | null = null;

  private crossfader = -1; // -1 = A, +1 = B
  private filterValue = 0; // -1 = LPF, +1 = HPF
  private lastMoveBanner: string | null = null;
  private bannerTimeout: number | null = null;
  private activePad: string | null = null;
  private preparing = false;
  /** Track identity for a transition from preparation through scheduled completion. */
  private transitionTargetTrackId: string | null = null;
  private warmingId: string | null = null;
  private runningMix: { plan: TransitionPlan; bars: number; startPos: number } | null = null;
  /** Raised whenever the user interrupts, so a mix still being prepared is dropped */
  private generation = 0;
  private wakeLock: { release: () => Promise<void>; addEventListener?: (type: 'release', listener: () => void) => void } | null = null;
  /** Invalidates wake-lock promises that resolve after playback has stopped or restarted. */
  private wakeLockGeneration = 0;
  private initializing = false;
  private loadingLabel: string | null = null;
  private lastSnapshotTime = 0;
  private chopperModulator: { deck: ActiveDeckState; oscillator: OscillatorNode; offset: ConstantSourceNode; depth: GainNode; stopping: boolean } | null = null;
  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === 'visible' && this.isPlaying && this.rafId !== null && !this.wakeLock) {
      void this.requestWakeLock();
    }
  };

  // Virtual platter scrub state
  /** Extra loop players used during a mix */
  private loopSources: Array<{
    source: AudioBufferSourceNode;
    gain: GainNode;
    deck: ActiveDeckState;
    buffer: AudioBuffer;
    track: Track | null;
    offset: number;
    rate: number;
    startAt: number;
    stopAt: number;
  }> = [];
  private pendingLoopRollStop: {
    deck: ActiveDeckState;
    source: AudioBufferSourceNode;
    stopAt: number;
  } | null = null;

  private scrubSource: AudioBufferSourceNode | null = null;
  private scrubGain: GainNode | null = null;
  private scrubFilter: BiquadFilterNode | null = null;
  private scrubFwdBuf: AudioBuffer | null = null;
  private scrubRevBuf: AudioBuffer | null = null;

  constructor(callbacks: EngineCallbacks, audioContextFactory?: () => AudioContext) {
    this.callbacks = callbacks;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.audioContextFactory = audioContextFactory ?? (() => {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      return new AudioCtx();
    });
  }

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const ctx = this.audioContextFactory();
    this.ctx = ctx;

    // Master chain: Live tension filter -> Soft Compressor/Limiter -> Master Gain -> Output
    const liveFilter = ctx.createBiquadFilter();
    liveFilter.type = 'allpass';
    liveFilter.frequency.value = 1000;
    liveFilter.Q.value = 0.7;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = MASTER_OUTPUT_CONFIG.compressorThresholdDb;
    compressor.knee.value = MASTER_OUTPUT_CONFIG.compressorKneeDb;
    compressor.ratio.value = MASTER_OUTPUT_CONFIG.compressorRatio;
    compressor.attack.value = MASTER_OUTPUT_CONFIG.compressorAttackSec;
    compressor.release.value = MASTER_OUTPUT_CONFIG.compressorReleaseSec;

    // Final oversampled soft-knee safety shaper. The compressor provides
    // musical gain control; this stage catches correlated deck/FX peaks that
    // can otherwise exceed full scale during short transients.
    const peakGuard = ctx.createWaveShaper();
    const peakCurve = buildMasterPeakGuardCurve();
    peakGuard.curve = peakCurve;
    peakGuard.oversample = MASTER_OUTPUT_CONFIG.peakGuardOversample;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1;

    // Shared tempo-synced Delay FX bus
    const delayNode = ctx.createDelay(4.0);
    delayNode.delayTime.value = 0.375; // 3/4 beat @ 120 default
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'bandpass';
    delayFilter.frequency.value = 1100;
    delayFilter.Q.value = 0.4;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = DELAY_FEEDBACK_NEUTRAL;
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    const delayReturn = ctx.createGain();
    delayReturn.gain.value = 1;
    delayFilter.connect(delayReturn);
    delayReturn.connect(liveFilter);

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
    headroom.gain.value = MASTER_OUTPUT_CONFIG.headroomGain;
    const transportDelay = ctx.createDelay(0.05);
    transportDelay.delayTime.value = TRANSPORT_LOOKAHEAD_FRAMES / ctx.sampleRate;
    const transportGate = ctx.createGain();
    transportGate.gain.value = 1;
    liveFilter.connect(transportDelay);
    transportDelay.connect(transportGate);
    transportGate.connect(headroom);
    headroom.connect(compressor);
    compressor.connect(peakGuard);
    peakGuard.connect(masterGain);
    masterGain.connect(ctx.destination);
    this.recorder = new MixRecorder(ctx, masterGain);

    this.liveFilter = liveFilter;
    this.compressor = compressor;
    this.masterGain = masterGain;
    this.delayNode = delayNode;
    this.delayFeedback = delayFeedback;
    this.delayFilter = delayFilter;
    this.delayReturn = delayReturn;
    this.transportGate = transportGate;
    this.transportClosed = false;
    this.reverbNode = reverbNode;
    this.reverbWet = reverbWet;
    this.outputGraphNodes = [
      liveFilter, compressor, peakGuard, masterGain,
      delayNode, delayFilter, delayFeedback,
      reverbNode, reverbHp, reverbWet, headroom,
      delayReturn, transportDelay, transportGate,
    ];

    this.deckA = this.createDeckState('A');
    this.deckB = this.createDeckState('B');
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
    mid.Q.value = 1.0;
    mid.gain.value = 0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 4600;
    high.gain.value = 0;

    const filter = ctx.createBiquadFilter();
    filter.type = 'allpass';
    filter.frequency.value = 1000;
    filter.Q.value = 0.9;

    const sweepHighpass = ctx.createBiquadFilter();
    sweepHighpass.type = 'highpass';
    sweepHighpass.frequency.value = 20;
    sweepHighpass.Q.value = FLAT_Q;
    const sweepLowpass = ctx.createBiquadFilter();
    sweepLowpass.type = 'lowpass';
    sweepLowpass.frequency.value = 20000;
    sweepLowpass.Q.value = FLAT_Q;
    const sweepDryGain = ctx.createGain();
    sweepDryGain.gain.value = 1;
    const sweepHighGain = ctx.createGain();
    sweepHighGain.gain.value = 0;
    const sweepLowGain = ctx.createGain();
    sweepLowGain.gain.value = 0;

    const gain = ctx.createGain();
    gain.gain.value = id === 'A' ? 1 : 0;
    const crossfaderGain = ctx.createGain();
    crossfaderGain.gain.value = id === 'A' ? 1 : 0;
    const chopperGate = ctx.createGain();
    chopperGate.gain.value = 1;

    const bass = ctx.createGain();
    bass.gain.value = 1;
    // Preserve stereo through the bass branch. A forced mono fold-down can
    // cancel anti-phase low-frequency content before the master output.
    crossover.connect(bassLp);
    bassLp.connect(bass);

    const delaySend = ctx.createGain();
    delaySend.gain.value = 0;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0;

    low.connect(body);
    body.connect(body2);
    body2.connect(mid);
    mid.connect(high);
    high.connect(vocal);
    vocal.connect(filter);
    bass.connect(filter);
    // Keep filter topology stable during playback. BiquadFilterNode.type is not
    // an AudioParam, so changing it in a future sweep would take effect immediately.
    filter.connect(sweepDryGain);
    filter.connect(sweepHighpass);
    sweepHighpass.connect(sweepHighGain);
    filter.connect(sweepLowpass);
    sweepLowpass.connect(sweepLowGain);
    sweepDryGain.connect(gain);
    sweepHighGain.connect(gain);
    sweepLowGain.connect(gain);
    gain.connect(crossfaderGain);
    crossfaderGain.connect(chopperGate);
    chopperGate.connect(this.liveFilter!);

    // Post-filter FX sends so echo/reverb tails persist cleanly when deck gain cuts!
    filter.connect(delaySend);
    delaySend.connect(this.delayNode!);
    filter.connect(reverbSend);
    reverbSend.connect(this.reverbNode!);

    return {
      id,
      nodes: { low, body, body2, lowCut, crossover, bassLp, mid, high, vocal, filter, sweepHighpass, sweepLowpass, sweepDryGain, sweepHighGain, sweepLowGain, gain, crossfaderGain, chopperGate, bass, delaySend, reverbSend },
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
      rateCurve: null,
    };
  }

  /** Apply the equal-power crossfader only at its dedicated stage. */
  private setCrossfaderStage(a: number, b: number, at = this.ctx?.currentTime ?? 0): void {
    if (!this.deckA || !this.deckB || !this.ctx) return;
    for (const [param, value] of [[this.deckA.nodes.crossfaderGain.gain, a], [this.deckB.nodes.crossfaderGain.gain, b]] as const) {
      param.cancelScheduledValues(at);
      param.setTargetAtTime(value, at, 0.02);
    }
  }

  /** During a technique transition the programme envelopes own the blend; bypass manual crossfading. */
  private neutralizeCrossfaderForTransition(at: number): void {
    this.setCrossfaderStage(1, 1, at);
  }

  private restoreActiveDeckCrossfader(at = this.ctx?.currentTime ?? 0): void {
    this.setCrossfaderStage(this.activeDeckId === 'A' ? 1 : 0, this.activeDeckId === 'B' ? 1 : 0, at);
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
    if (deck.rateCurve) {
      let remaining = Math.max(0, now - deck.rateCurve.startCtx);
      let played = 0;
      for (const segment of deck.rateCurve.segments) {
        const duration = Math.max(0.000001, segment.durationSec);
        const x = Math.min(remaining, duration);
        played += segment.from * x + ((segment.to - segment.from) * x * x) / (2 * duration);
        remaining -= x;
        if (remaining <= 0) return played;
      }
      const finalRate = deck.rateCurve.segments.at(-1)?.to ?? deck.playbackRate;
      return played + remaining * finalRate;
    }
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
    if (deck.rateCurve) {
      let elapsed = Math.max(0, now - deck.rateCurve.startCtx);
      for (const segment of deck.rateCurve.segments) {
        if (elapsed <= segment.durationSec) {
          const x = elapsed / Math.max(0.000001, segment.durationSec);
          return segment.from + (segment.to - segment.from) * x;
        }
        elapsed -= segment.durationSec;
      }
      return deck.rateCurve.segments.at(-1)?.to ?? deck.playbackRate;
    }
    if (deck.rampEndCtx <= deck.rampStartCtx || now <= deck.rampStartCtx) return deck.playbackRate;
    const x = Math.min(1, (now - deck.rampStartCtx) / (deck.rampEndCtx - deck.rampStartCtx));
    return deck.playbackRate + (deck.rampRate - deck.playbackRate) * x;
  }

  private resetDeckProcessing(deck: ActiveDeckState, targetGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // A deck is reused across tracks: restore every parallel sweep branch so a
    // previous transition cannot colour the next track.
    for (const node of [deck.nodes.sweepDryGain, deck.nodes.sweepHighGain, deck.nodes.sweepLowGain]) {
      node.gain.cancelScheduledValues(now);
    }
    deck.nodes.sweepDryGain.gain.setValueAtTime(1, now);
    deck.nodes.sweepHighGain.gain.setValueAtTime(0, now);
    deck.nodes.sweepLowGain.gain.setValueAtTime(0, now);
    deck.nodes.sweepHighpass.frequency.cancelScheduledValues(now);
    deck.nodes.sweepHighpass.frequency.setValueAtTime(20, now);
    deck.nodes.sweepLowpass.frequency.cancelScheduledValues(now);
    deck.nodes.sweepLowpass.frequency.setValueAtTime(20000, now);
    deck.nodes.vocal.gain.cancelScheduledValues(now);
    deck.nodes.vocal.gain.setValueAtTime(1, now);
    deck.nodes.low.gain.cancelScheduledValues(now);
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
    deck.nodes.filter.Q.value = 0.9;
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
    if (this.chopperModulator?.deck !== deck) {
      deck.nodes.chopperGate.gain.cancelScheduledValues(now);
      deck.nodes.chopperGate.gain.setValueAtTime(1, now);
    }
    deck.gainValue = targetGain;
    deck.playbackRate = 1;
    deck.rampEndCtx = 0;
    deck.rampStartCtx = 0;
  }

  private stopDeckSource(deck: ActiveDeckState): void {
    if (deck.source) {
      const source = deck.source;
      source.onended = null;
      try {
        source.stop();
      } catch {
        // A source that has already ended still needs its graph disconnected.
      } finally {
        source.disconnect();
      }
      deck.source = null;
    }
    if (deck.bassSource) {
      const source = deck.bassSource;
      source.onended = null;
      try {
        source.stop();
      } catch {
        // A source that has already ended still needs its graph disconnected.
      } finally {
        source.disconnect();
      }
      deck.bassSource = null;
    }
    deck.isPlaying = false;
  }

  private stopChopper(immediate = false): void {
    const modulator = this.chopperModulator;
    if (!modulator || (modulator.stopping && !immediate)) return;
    const ctx = this.ctx;
    const now = ctx?.currentTime ?? 0;
    const releaseEnd = now + 0.006;
    modulator.stopping = true;
    if (immediate) {
      // dispose() closes the AudioContext immediately after stopping effects.
      // Do not rely on onended here: a closing context is not a safe cleanup
      // clock for the chopper's oscillator and ConstantSourceNode.
      modulator.oscillator.onended = null;
      try { modulator.oscillator.stop(now); } catch { /* already stopped */ }
      try { modulator.offset.stop(now); } catch { /* already stopped */ }
      try { modulator.oscillator.disconnect(); } catch { /* already disconnected */ }
      try { modulator.depth.disconnect(); } catch { /* already disconnected */ }
      try { modulator.offset.disconnect(); } catch { /* already disconnected */ }
      if (this.chopperModulator === modulator) this.chopperModulator = null;
      if (this.activePad === 'chopper') this.activePad = null;
      return;
    }
    // Fade the modulation depth away while its offset rises to unity. This
    // avoids an instantaneous gain jump when the user releases the gate.
    modulator.depth.gain.cancelScheduledValues(now);
    modulator.depth.gain.setValueAtTime(modulator.depth.gain.value, now);
    modulator.depth.gain.linearRampToValueAtTime(0, releaseEnd);
    modulator.offset.offset.cancelScheduledValues(now);
    modulator.offset.offset.setValueAtTime(modulator.offset.offset.value, now);
    modulator.offset.offset.linearRampToValueAtTime(1, releaseEnd);
    modulator.oscillator.onended = () => {
      modulator.oscillator.disconnect();
      modulator.depth.disconnect();
      modulator.offset.disconnect();
      const endedAt = this.ctx?.currentTime ?? releaseEnd;
      modulator.deck.nodes.chopperGate.gain.cancelScheduledValues(endedAt);
      modulator.deck.nodes.chopperGate.gain.setValueAtTime(1, endedAt);
      if (this.chopperModulator === modulator) this.chopperModulator = null;
    };
    try { modulator.oscillator.stop(releaseEnd + 0.001); } catch { /* already stopped */ }
    try { modulator.offset.stop(releaseEnd + 0.001); } catch { /* already stopped */ }
    if (this.activePad === 'chopper') this.activePad = null;
  }

  private schedulePendingTimer(callback: () => void, delayMs: number): void {
    let timerId: number;
    timerId = window.setTimeout(() => {
      this.pendingTimers = this.pendingTimers.filter((pendingId) => pendingId !== timerId);
      if (!this.ctx) return;
      callback();
    }, delayMs);
    this.pendingTimers.push(timerId);
  }

  private clearScheduledTimers(): void {
    if (this.transitionTimer !== null) {
      this.transitionTimer.cancel();
      this.transitionTimer = null;
    }
    this.pendingTimers.forEach((id) => window.clearTimeout(id));
    this.pendingTimers = [];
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

  private markBufferUnavailable(track: Track, reason: string): void {
    if (this.unavailableBufferIds.has(track.id)) return;
    this.unavailableBufferIds.add(track.id);
    this.loadingLabel = null;
    this.setBanner(`Skipped ${track.title} (audio unavailable)`);
    this.callbacks.onTrackUnavailable?.(track.id, reason);
  }

  public async ensureBuffer(track: Track): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(track.id);
    if (cached) {
      await this.analyzeIfNeeded(track, cached).catch(() => undefined);
      return cached;
    }
    if (this.unavailableBufferIds.has(track.id)) return null;

    const ctx = this.ensureContext();
    if (track.source === 'demo' && track.demoKey) {
      this.loadingLabel = `Synthesizing ${track.title}…`;
      this.emitSnapshot(true);
      try {
        await new Promise((r) => setTimeout(r, 12));
        const rendered = renderDemoTrack(ctx, track.demoKey);
        this.cacheBuffer(track.id, rendered.buffer);
        await this.analyzeIfNeeded(track, rendered.buffer).catch(() => undefined);
        this.callbacks.onTrackWaveformReady(track.id, rendered.peaks, rendered.duration);
        this.loadingLabel = null;
        return rendered.buffer;
      } catch {
        this.markBufferUnavailable(track, 'demo render failed');
        return null;
      }
    }

    let stored: ArrayBuffer | null = null;
    try {
      stored = await loadAudioBlob(track.id);
    } catch {
      this.markBufferUnavailable(track, 'audio storage read failed');
      return null;
    }
    if (!stored) {
      this.markBufferUnavailable(track, 'audio file is missing');
      return null;
    }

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
      this.markBufferUnavailable(track, 'audio decode failed');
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
    if (Math.abs(12 * Math.log2(rate || 1)) < 0.3) {
      // No pitch correction is needed; release any older prepared copy rather
      // than retaining a full-track duplicate after the plan has changed.
      this.clearKeyLockJob();
      this.keyLockFailure = null;
      return;
    }
    const sourceTrack = active.track;
    const sourceBpm = sourceTrack?.bpm ?? track.bpm;
    const holdSec = (plan.bars * 240) / sourceBpm + 0.1;
    const glideSec = (8 * 240) / track.bpm;
    // Include every timing input in the cache identity. The same incoming track,
    // rate and entry point can require a different render when the outgoing BPM changes.
    const key = buildKeyLockCacheKey({
      incomingTrackId: track.id,
      outgoingTrackId: sourceTrack?.id ?? 'unknown',
      rate,
      entrySec: plan.mixInSec,
      bars: plan.bars,
      outgoingBpm: sourceBpm,
      holdSec,
      glideSec,
      sampleRate: buffer.sampleRate,
      bufferLength: buffer.length,
    });
    if (!key) {
      this.clearKeyLockJob();
      this.keyLockFailure = null;
      return;
    }
    if (isKeyLockRetryBlocked(this.keyLockFailure, key, Date.now())) return;
    if (this.keyLockFailure?.key !== key) this.keyLockFailure = null;
    if (this.keyLocked?.key === key) return;
    this.clearKeyLockJob();
    const job = { key, trackId: track.id, rate, buffer: null as AudioBuffer | null, promise: null as Promise<AudioBuffer> | null, controller: new AbortController() };
    this.keyLocked = job;
    job.promise = keyLockedCopy(this.ensureContext(), buffer, {
      entrySec: plan.mixInSec,
      rate,
      holdSec,
      glideSec,
    }, job.controller.signal);
    void job.promise.then(
      (copy) => {
        if (this.keyLocked === job) {
          job.buffer = copy;
          this.keyLockFailure = null;
        }
      },
      (err) => {
        if (this.keyLocked === job) {
          this.clearKeyLockJob();
          this.keyLockFailure = createKeyLockFailure(key, track.id, Date.now());
        }
        console.warn('Key lock unavailable', err);
      }
    );
  }

  public removeTrackCache(trackId: string): void {
    this.bufferCache.delete(trackId);
    // A render for a removed incoming track must not be reused by a later mix.
    if (this.keyLockFailure?.trackId === trackId) this.keyLockFailure = null;
    if (this.keyLocked?.trackId === trackId) this.clearKeyLockJob();
    // A removed incoming track invalidates the transition whether or not it
    // needed a pitch-corrected copy. Track the target during preparation too,
    // before the incoming deck has been assigned its source.
    if (this.transitionTargetTrackId === trackId && (this.preparing || this.isTransitioning)) {
      this.abortTransition();
      // abortTransition restores engine state synchronously; publish that state
      // immediately so the UI does not retain a stale "mixing" snapshot.
      this.emitSnapshot(true);
    }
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
    // A deck may have been the outgoing deck in the previous transition. Restore
    // the neutral parallel sweep mix before it is reused as an incoming deck.
    deck.nodes.sweepDryGain.gain.cancelScheduledValues(ctx.currentTime);
    deck.nodes.sweepHighGain.gain.cancelScheduledValues(ctx.currentTime);
    deck.nodes.sweepLowGain.gain.cancelScheduledValues(ctx.currentTime);
    deck.nodes.sweepDryGain.gain.setValueAtTime(1, startAt);
    deck.nodes.sweepHighGain.gain.setValueAtTime(0, startAt);
    deck.nodes.sweepLowGain.gain.setValueAtTime(0, startAt);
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
    src.connect(deck.nodes.low);
    src.connect(deck.nodes.crossover);
    src.onended = () => {
      // A naturally completed deck source must release its node and must not
      // clear a newer source installed by an immediate restart.
      src.disconnect();
      if (deck.source === src) {
        deck.source = null;
        if (!this.isTransitioning) deck.isPlaying = false;
      }
    };
    src.start(startAt, safeOffset);
    this.openTransport();

    deck.source = src;
    deck.bassSource = null;
    deck.buffer = buffer;
    deck.track = track;
    deck.startedAtCtx = startAt;
    deck.startOffset = safeOffset;
    deck.playbackRate = rate;
    deck.rampStartCtx = 0;
    deck.rampEndCtx = 0;
    deck.rateCurve = null;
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
    // A request may still be pending; invalidate it before releasing any lock already acquired.
    this.wakeLockGeneration++;
    if (this.rafId !== null) {
      window.clearInterval(this.rafId);
      this.rafId = null;
    }
    const lock = this.wakeLock;
    this.wakeLock = null;
    if (lock) {
      try {
        // The browser or OS may already have revoked the lock; stopping playback
        // must not create an unhandled rejection.
        void lock.release().catch(() => {});
      } catch {
        // Best-effort release only; playback shutdown must remain safe.
      }
    }
  }

  private async requestWakeLock(): Promise<void> {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void>; addEventListener?: (type: 'release', listener: () => void) => void }> };
        audioSession?: { type: string };
      };
      if (nav.audioSession) nav.audioSession.type = 'playback'; // iPhone: play with the silent switch on
      const requestGeneration = this.wakeLockGeneration;
      const lock = (await nav.wakeLock?.request('screen')) ?? null;
      if (!isCurrentWakeLockRequest(requestGeneration, this.wakeLockGeneration)) {
        // The user stopped playback while the browser permission/request was pending.
        await lock?.release();
        return;
      }
      this.wakeLock = lock;
      lock?.addEventListener?.('release', () => {
        if (this.wakeLock === lock) this.wakeLock = null;
        if (this.isPlaying && this.rafId !== null && document.visibilityState === 'visible') {
          void this.requestWakeLock();
        }
      });
    } catch {
      // not supported or refused; playback still works
    }
  }

  /** Cancels a mix in progress and leaves only the current song */
  private abortTransition(): void {
    // Capture the outgoing transport before cancellation. Some techniques (for
    // example Drop Swap) have already scheduled its BufferSource to stop; a
    // gain reset alone cannot revive that one-shot source.
    const wasTransitioning = this.isTransitioning;
    const activeBeforeAbort = this.deckA && this.deckB ? this.getActiveDeck() : null;
    const restoreOutgoing = wasTransitioning && this.isPlaying && activeBeforeAbort?.isPlaying &&
      activeBeforeAbort.track && activeBeforeAbort.buffer && this.ctx
      ? {
          deck: activeBeforeAbort,
          track: activeBeforeAbort.track,
          buffer: activeBeforeAbort.buffer,
          offset: this.getDeckPosition(activeBeforeAbort),
          rate: this.rateAt(activeBeforeAbort, this.ctx.currentTime),
          heardFromSec: activeBeforeAbort.heardFromSec,
        }
      : null;
    // A cancelled mix stops the incoming song and its effects mid-sample.
    const dip = wasTransitioning && !this.transportClosed;
    if (dip) this.closeTransport();
    // Only when the song carries on: Pause deliberately leaves the echo tail ringing.
    if (restoreOutgoing) this.flushEcho();
    this.recorder?.cancel();
    this.stopChopper();
    this.stopTransientSources();
    this.generation++;
    this.preparing = false;
    this.transitionTargetTrackId = null;
    // An aborted transition no longer owns its prewarm; prevent a late WASM render from repopulating it.
    this.clearKeyLockJob();
    let loopRollResume: {
      deck: ActiveDeckState;
      buffer: AudioBuffer;
      track: Track;
      offset: number;
      rate: number;
    } | null = null;
    const pendingRoll = this.pendingLoopRollStop;
    if (pendingRoll && this.ctx && this.deckA && this.deckB) {
      const now = this.ctx.currentTime;
      const decision = resolveLoopRollAbortDecision({
        pendingRoll,
        activeDeck: this.getActiveDeck(),
        now,
        sources: this.loopSources,
        fallbackOffset: pendingRoll.deck === this.getActiveDeck()
          ? this.getDeckPosition(pendingRoll.deck) : 0,
        fallbackRate: pendingRoll.deck.playbackRate,
      });
      if (decision.kind === 'restore-original') {
        // AudioBufferSourceNode.stop() may be rescheduled before the source
        // has ended. Move the pending stop out of the way so abort-before-roll
        // leaves the original outgoing source playing.
        preserveLoopRollOriginalSource(decision.source, now);
      } else if (decision.kind === 'resume-roll') {
        // The original source has handed off. Resume the selected managed
        // cycle at its exact buffer position before cleaning up.
        const track = decision.deck.track;
        const buffer = decision.deck.buffer;
        if (track && buffer) {
          loopRollResume = {
            deck: decision.deck,
            buffer,
            track,
            offset: decision.offset,
            rate: decision.rate,
          };
        }
      }
    }
    this.pendingLoopRollStop = null;
    this.stopLoopSources();
    this.clearScheduledTimers();
    if (this.transitionLoopRestore) {
      const restore = this.transitionLoopRestore;
      if (this.getActiveDeck()?.source === restore.source) {
        restore.source.loop = restore.loop;
        restore.source.loopStart = restore.loopStart;
        restore.source.loopEnd = restore.loopEnd;
      }
      this.transitionLoopRestore = null;
    }
    if (!this.deckA || !this.deckB) return;
    const active = this.getActiveDeck();
    // Capture the outgoing deck's pre-transition playback rate before the
    // processing reset. Vinyl/Dub Brake schedule a source playbackRate ramp
    // directly; resetting only the deck gain/EQ would leave the song slowing
    // towards silence after its incoming track was deleted.
    const activeRate = this.ctx && active.source
      ? this.rateAt(active, this.ctx.currentTime)
      : active.playbackRate;
    // Transition automation may already have attenuated the outgoing deck or
    // altered its EQ/bass/filter. Restore the current song when a mix is cancelled.
    if (active.track && active.buffer && this.ctx) {
      const now = this.ctx.currentTime;
      this.resetDeckProcessing(active, this.levelOf(active.track));
      if (active.source && Number.isFinite(activeRate) && activeRate > 0) {
        active.source.playbackRate.cancelScheduledValues(now);
        active.source.playbackRate.setValueAtTime(activeRate, now);
        if (active.bassSource) {
          active.bassSource.playbackRate.cancelScheduledValues(now);
          active.bassSource.playbackRate.setValueAtTime(activeRate, now);
        }
        active.playbackRate = activeRate;
        active.rampRate = activeRate;
        active.rampStartCtx = 0;
        active.rampEndCtx = 0;
        active.rateCurve = null;
      }
      active.role = 'playing';
    }
    this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
    this.restoreActiveDeckCrossfader();
    const other = this.getOtherDeck();
    this.stopDeckSource(other);
    this.resetDeckProcessing(other, 0);
    other.role = 'idle';
    if (loopRollResume && this.ctx) {
      this.startDeckPlayback(
        loopRollResume.deck,
        loopRollResume.buffer,
        loopRollResume.track,
        loopRollResume.offset,
        loopRollResume.rate,
        false
      );
      const gain = loopRollResume.deck.nodes.gain.gain;
      const now = this.ctx.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(0.0001, now);
      gain.linearRampToValueAtTime(this.levelOf(loopRollResume.track), now + 0.012);
      loopRollResume.deck.role = 'playing';
    }
    if (restoreOutgoing && this.ctx) {
      const { deck, track, buffer, offset, rate, heardFromSec } = restoreOutgoing;
      // Recreate rather than merely un-fade: an outgoing one-shot source may
      // already have a future stop scheduled by the technique being cancelled.
      this.stopDeckSource(deck);
      this.resetDeckProcessing(deck, this.levelOf(track));
      this.startDeckPlayback(deck, buffer, track, offset, rate, false);
      deck.role = 'playing';
      deck.heardFromSec = heardFromSec;
    }
    this.isTransitioning = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
    if (dip) this.openTransport();
  }

  private stopLoopSources(): void {
    const sources = this.loopSources;
    this.loopSources = [];
    for (const managed of sources) {
      // Detach cleanup before stopping so onended cannot mutate the collection
      // while this cancellation pass is iterating it.
      managed.source.onended = null;
      try {
        managed.source.stop();
      } catch {
        // already stopped
      }
      managed.source.disconnect();
      managed.gain.disconnect();
    }
  }

  private restartActive(sec: number, loop = false, loopBars = 4): void {
    const active = this.getActiveDeck();
    if (!active.track || !active.buffer || !this.ctx) return;
    this.closeTransport();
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
    this.closeTransport();
    this.stopDeckSource(other);
    this.resetDeckProcessing(other, 0);
    other.role = 'idle';

    this.levels.delete(track.id);
    this.resetDeckProcessing(active, this.levelOf(track));
    active.role = 'playing';
    this.startDeckPlayback(active, buf, track, startSec, 1, false);
    active.heardFromSec = startSec;
    this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
    this.restoreActiveDeckCrossfader();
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
    this.closeTransport();
    const active = this.getActiveDeck();
    if (active.isPlaying) {
      active.startOffset = this.getDeckPosition(active);
      this.stopDeckSource(active);
    }
    // Pause is a hard transport stop: tear down the chopper sources now rather
    // than relying on an AudioContext-clock release callback after playback stops.
    this.stopChopper(true);
    this.abortTransition();
    // A first-track decode may still be pending. Invalidate its UI loading state
    // as well as its generation so a late completion cannot leave the player stuck.
    this.initializing = false;
    this.loadingLabel = null;
    this.isPlaying = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;
    // Reopen once the stop has passed, so echo and reverb tails still ring out.
    this.openTransport();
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
      this.closeTransport();
      this.startDeckPlayback(active, active.buffer, active.track, active.startOffset, 1, false);
      this.isPlaying = true;
      this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
      this.restoreActiveDeckCrossfader();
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

  public setLoopRollRate(rate: LoopRollRate): void {
    if (!isLoopRollRate(rate)) return;
    // A roll is scheduled as a finite set of one-shots; changes apply to the next activation.
    this.loopRollRate = rate;
    this.emitSnapshot(true);
  }

  public setEchoFeedback(value: number): void {
    const feedback = resolveEchoFeedback(value);
    if (feedback === null) return;
    // Applies to the next Echo Out activation; changing a running feedback
    // envelope mid-tail would create a discontinuity in the scheduled gesture.
    this.echoFeedback = feedback;
    this.emitSnapshot(true);
  }

  public setEchoDivision(division: EchoDivision): void {
    if (!isEchoDivision(division)) return;
    this.echoDivision = division;
    const active = this.getActiveDeck();
    const beatSec = active?.track?.bpm ? 60 / active.track.bpm : 0.5;
    const delaySec = resolveEchoDelaySeconds(beatSec, division);
    if (this.ctx && this.delayNode && delaySec !== null) {
      // A short audio-clock glide avoids an abrupt delay-time discontinuity.
      this.delayNode.delayTime.setTargetAtTime(delaySec, this.ctx.currentTime, 0.025);
    }
    this.emitSnapshot(true);
  }

  public toggleLoop(bars = 4): void {
    const active = this.getActiveDeck();
    // Reject unsupported values before touching the playing source. UI and
    // engine share the same finite DJ-console length set.
    if (!active?.track || !active.buffer || !this.isPlaying || !isSupportedLoopLength(bars)) return;
    const pos = this.getDeckPosition(active);
    const beatSec = 60 / active.track.bpm;
    const localBeat = fitLocalBeat(active.buffer, pos, beatSec);
    const gridOrigin = Number.isFinite(active.track.gridOffsetSec) ? (active.track.gridOffsetSec ?? 0) : 0;
    const gridBeat = gridOrigin + Math.round((pos - gridOrigin) / beatSec) * beatSec;
    const loopStart = Math.max(0, Math.min(active.buffer.duration - 0.1, localBeat.reliable ? pos + localBeat.offsetSec : gridBeat));
    if (!(active.isLooping && active.loopBars === bars) &&
        !resolveLoopWindow(loopStart, active.buffer.duration, active.track.bpm, bars)) {
      this.setBanner(`Not enough track remaining for a ${formatLoopLength(bars)} loop`);
      this.emitSnapshot(true);
      return;
    }
    if (active.isLooping && active.loopBars === bars) {
      this.restartActive(pos);
      this.activePad = null;
      this.setBanner('Loop released');
    } else {
      this.restartActive(loopStart, true, bars);
      this.activePad = `loop-${bars}`;
      this.setBanner(`Locked ${formatLoopLength(bars)} loop`);
    }
    this.emitSnapshot(true);
  }

  public setCrossfader(val: number): void {
    // Automated transition envelopes own the blend. Ignore manual fader input
    // until handoff/abort restores the active-deck hard-pan.
    if (this.isTransitioning) return;
    this.crossfader = Math.max(-1, Math.min(1, val));
    if (!this.ctx || !this.deckA || !this.deckB) return;
    const angle = ((this.crossfader + 1) / 2) * (Math.PI / 2);
    const gA = Math.cos(angle);
    const gB = Math.sin(angle);
    const now = this.ctx.currentTime;
    this.setCrossfaderStage(gA, gB, now);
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
    this.trackTransient(osc, [g]);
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
    this.trackTransient(src, [bp, g]);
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
    this.trackTransient(src, [hp, g]);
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
      this.trackTransient(src, [hp, g]);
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
      this.trackTransient(src, [hp, g]);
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

  private fireBackspinBuffer(buffer: AudioBuffer, fromSec: number, durSec: number, lead = 0, initialGain = 0.85): void {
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
    const startGain = Math.max(0.0001, initialGain);
    g.gain.setValueAtTime(startGain, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, startGain * 0.012), now + durSec);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.liveFilter);
    this.trackTransient(src, [bp, g]);
    src.start(now);
    src.stop(now + durSec + 0.05);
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
      const delaySec = resolveEchoDelaySeconds(beat, this.echoDivision);
      if (delaySec === null) {
        this.setBanner('Echo Freeze unavailable — selected delay is outside the supported range');
        return;
      }
      this.activePad = 'echo_freeze';
      this.openEcho();
      this.delayNode!.delayTime.setTargetAtTime(delaySec, now, 0.02);
      this.delayFeedback!.gain.setValueAtTime(0.72, now);
      active.nodes.delaySend.gain.cancelScheduledValues(now);
      active.nodes.delaySend.gain.setValueAtTime(0.95, now);
      active.nodes.delaySend.gain.exponentialRampToValueAtTime(0.001, now + beat * 4);
      this.setBanner('Echo Freeze active');
      this.schedulePendingTimer(() => {
        this.activePad = null;
        this.emitSnapshot(true);
      }, beat * 4000);
    } else if (pad === 'fakeout_cut') {
      this.activePad = 'fakeout_cut';
      active.nodes.gain.gain.cancelScheduledValues(now);
      active.nodes.gain.gain.setValueAtTime(0.001, now);
      active.nodes.gain.gain.setValueAtTime(0.001, now + beat * 1.25);
      active.nodes.gain.gain.linearRampToValueAtTime(level, now + beat * 1.3);
      this.triggerSubBoom(0.85, beat * 1.25);
      this.setBanner('Fake-Out blackout → slam!');
      this.schedulePendingTimer(() => {
        this.activePad = null;
        this.emitSnapshot(true);
      }, beat * 1600);
    } else if (pad === 'slip_roll') {
      const firstSliceSec = resolveLoopRollSubdivisionSec(beat, this.loopRollRate);
      if (firstSliceSec === null) {
        this.setBanner('Slip Roll unavailable — invalid subdivision');
        return;
      }
      this.activePad = 'slip_roll';
      const pos = this.getDeckPosition(active);
      const slice = createForwardSlice(ctx, active.buffer, pos, firstSliceSec);
      const dur = beat * 2;
      let cursor = 0;
      while (cursor < dur) {
        const div = cursor < dur * 0.4 ? firstSliceSec : cursor < dur * 0.75 ? firstSliceSec / 2 : firstSliceSec / 4;
        const src = ctx.createBufferSource();
        src.buffer = slice;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.9, now + cursor);
        g.gain.setValueAtTime(0.001, now + cursor + Math.min(div * 0.94, div));
        src.connect(g);
        g.connect(this.liveFilter!);
        this.trackTransient(src, [g]);
        src.start(now + cursor);
        src.stop(now + cursor + div);
        cursor += div;
      }
      active.nodes.gain.gain.cancelScheduledValues(now);
      active.nodes.gain.gain.setValueAtTime(0.001, now);
      active.nodes.gain.gain.setValueAtTime(0.001, now + dur);
      // Restore on the audio clock with a short ramp to avoid a discontinuous
      // gain step at the end of the roll.
      active.nodes.gain.gain.linearRampToValueAtTime(level, now + dur + 0.012);
      this.setBanner(`Slip Roll ${this.loopRollRate} → half → quarter`);
      this.schedulePendingTimer(() => {
        this.activePad = null;
        this.emitSnapshot(true);
      }, dur * 1000);
    } else if (pad === 'stab') {
      this.activePad = 'stab';
      this.fireScratchPattern(active.buffer, Math.max(0, active.track.dropSec), active.track.bpm, 'stab', beat * 2);
      this.setBanner('Scratch Stab hit');
      this.schedulePendingTimer(() => {
        this.activePad = null;
        this.emitSnapshot(true);
      }, 480);
    } else if (pad === 'chopper') {
      if (this.chopperModulator) {
        if (this.chopperModulator.stopping) {
          this.setBanner('Chopper gate releasing');
          return;
        }
        this.stopChopper();
        this.setBanner('Chopper gate off');
      } else {
        const modulation = resolveChopperModulation(beat);
        if (!modulation) {
          this.setBanner('Chopper unavailable — invalid tempo');
          return;
        }
        const gate = active.nodes.chopperGate.gain;
        gate.cancelScheduledValues(now);
        gate.setValueAtTime(0, now);
        const oscillator = ctx.createOscillator();
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(modulation.frequencyHz, now);
        const depth = ctx.createGain();
        depth.gain.value = modulation.depth;
        const offset = ctx.createConstantSource();
        offset.offset.value = modulation.offset;
        oscillator.connect(depth);
        depth.connect(gate);
        offset.connect(gate);
        this.chopperModulator = { deck: active, oscillator, offset, depth, stopping: false };
        oscillator.start(now);
        offset.start(now);
        this.activePad = 'chopper';
        this.setBanner('Trans Chopper 1/16 engaged');
      }
    } else if (pad === 'vinyl_brake_hold') {
      this.activePad = 'vinyl_brake_hold';
      if (active.source) {
        // Rebase the playhead before replacing any previous tempo-match ramp.
        // The same piecewise-linear curve is used by Web Audio and getDeckPosition,
        // so the UI/auto-mix clock follows the audible slowed record instead of
        // continuing to advance at 1x while the source is braking.
        active.startOffset = this.getDeckPosition(active);
        active.startedAtCtx = now;
        active.playbackRate = 1;
        active.rampStartCtx = 0;
        active.rampEndCtx = 0;
        active.rampRate = 1;
        active.rateCurve = {
          startCtx: now,
          segments: [
            { durationSec: 0.65, from: 1, to: 0.08 },
            { durationSec: 0.45, from: 0.08, to: 1 },
          ],
        };
        active.source.playbackRate.cancelScheduledValues(now);
        active.source.playbackRate.setValueAtTime(1, now);
        active.source.playbackRate.linearRampToValueAtTime(0.08, now + 0.65);
        active.source.playbackRate.linearRampToValueAtTime(1, now + 1.1);
        if (active.bassSource) {
          active.bassSource.playbackRate.cancelScheduledValues(now);
          active.bassSource.playbackRate.setValueAtTime(1, now);
          active.bassSource.playbackRate.linearRampToValueAtTime(0.08, now + 0.65);
          active.bassSource.playbackRate.linearRampToValueAtTime(1, now + 1.1);
        }
      }
      this.setBanner('Turntable brake dip');
      this.schedulePendingTimer(() => {
        this.activePad = null;
        this.emitSnapshot(true);
      }, 1150);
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
      const previous = this.scrubSource;
      try {
        previous.stop();
      } catch {
        // A previously ended scrub source still needs its graph disconnected.
      } finally {
        previous.disconnect();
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
    this.openTransport();
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
      if (this.scrubSource === src) {
        this.scrubSource = null;
        this.scrubGain = null;
        this.scrubFilter = null;
      }
    };
    src.start(now);
    src.stop(now + 0.15);

    this.scrubSource = src;
    this.scrubGain = g;
    this.scrubFilter = bp;
  }

  public endScrub(): void {
    const active = this.getActiveDeck();
    if (this.ctx && active && this.isPlaying) {
      active.nodes.gain.gain.setTargetAtTime(active.track ? this.levelOf(active.track) : 1, this.ctx.currentTime, 0.03);
    }
    if (this.scrubGain && this.ctx) {
      this.scrubGain.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.02);
    }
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
    const active = this.getActiveDeck();
    if (!active?.track || !this.isPlaying || this.isTransitioning || this.preparing) return;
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
    try {
      await this.executeTransitionInternal(toTrack, plan, mixAtSec);
    } catch (error) {
      console.error('[DJ-Mix] Transition setup failed; restoring the current deck.', error);
      this.abortTransition();
      this.setBanner('Mix setup failed; continuing the current song');
      this.emitSnapshot(true);
    }
  }

  private async executeTransitionInternal(toTrack: Track, plan: TransitionPlan, mixAtSec?: number): Promise<void> {
    if (!this.isPlaying || this.isTransitioning || this.preparing) return;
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
    this.transitionTargetTrackId = toTrack.id;
    const generation = this.generation;
    const inBuf = await this.ensureBuffer(toTrack);
    if (generation !== this.generation || !this.isPlaying) return;
    this.preparing = false;
    if (!inBuf) {
      this.transitionTargetTrackId = null;
      // Keep the current song active. The unavailable-track callback has
      // excluded this candidate from future queue selection; never report a
      // failed decode as a successful track handoff.
      this.setBanner(`Skipped ${toTrack.title} (audio unavailable)`);
      this.emitSnapshot(true);
      return;
    }
    outDeck = this.getActiveDeck();
    inDeck = this.getOtherDeck();
    const fromTrack = outDeck.track!;
    const outBuffer = outDeck.buffer!;

    this.clearScheduledTimers();
    this.stopLoopSources();
    this.stopChopper();
    const ctxNow = ctx.currentTime;
    this.isTransitioning = true;
    this.neutralizeCrossfaderForTransition(ctxNow);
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
    // Key-lock rendering is part of transition readiness, not a best-effort background enhancement.
    // Wait for the exact rate/entry/length job before scheduling the incoming source.
    let job = this.keyLocked;
    const needsKeyLock = overlaps && Math.abs(12 * Math.log2(syncRate || 1)) >= 0.3;
    if (!needsKeyLock) {
      // A previous prewarm is irrelevant to this transition. Drop its full-track
      // copy so it cannot occupy memory until another key-lock job is prepared.
      this.clearKeyLockJob();
      job = null;
    }
    let keyLockFailed = false;
    const holdSec = (bars * 240) / fromTrack.bpm + 0.1;
    const glideSec = (8 * 240) / toTrack.bpm;
    const key = buildKeyLockCacheKey({
      incomingTrackId: toTrack.id,
      outgoingTrackId: fromTrack.id,
      rate: syncRate,
      entrySec,
      bars,
      outgoingBpm: fromTrack.bpm,
      holdSec,
      glideSec,
      sampleRate: inBuf.sampleRate,
      bufferLength: inBuf.length,
    });
    if (needsKeyLock && !key) {
      keyLockFailed = true;
      this.setBanner('Key lock unavailable — transition will use pitch-shifted playback');
    }
    if (needsKeyLock && key && isKeyLockRetryBlocked(this.keyLockFailure, key, Date.now())) {
      keyLockFailed = true;
      this.setBanner('Key lock temporarily unavailable — transition will use pitch-shifted playback');
    }
    if (needsKeyLock && key && !keyLockFailed && (!job || job.key !== key)) {
      if (this.keyLockFailure?.key !== key) this.keyLockFailure = null;
      this.clearKeyLockJob();
      job = { key, trackId: toTrack.id, rate: syncRate, buffer: null, promise: null, controller: new AbortController() };
      this.keyLocked = job;
      job.promise = keyLockedCopy(ctx, inBuf, {
        entrySec, rate: syncRate,
        holdSec,
        glideSec,
      }, job.controller.signal);
      void job.promise.then(
        (copy) => {
          if (this.keyLocked === job) {
            job!.buffer = copy;
            this.keyLockFailure = null;
          }
        },
        (err) => {
          if (this.keyLocked === job) {
            this.clearKeyLockJob();
            this.keyLockFailure = createKeyLockFailure(key, toTrack.id, Date.now());
          }
          console.warn('Key lock unavailable', err);
        }
      );
    }
    if (needsKeyLock && key && job?.key === key && job.promise && !job.buffer) {
      try { job.buffer = await awaitKeyLockReady(job.promise, KEY_LOCK_READY_TIMEOUT_MS); }
      catch {
        keyLockFailed = true;
        if (this.keyLocked === job) this.clearKeyLockJob();
        if (generation === this.generation && this.isPlaying && key) {
          this.keyLockFailure = createKeyLockFailure(key, toTrack.id, Date.now());
        }
        this.setBanner('Key lock unavailable — transition will use pitch-shifted playback');
      }
      if (generation !== this.generation || !this.isPlaying) return;
      if (!keyLockFailed && this.keyLocked !== job) {
        // The cache identity changed without a generation change. Do not leave
        // this transition marked active after abandoning its readiness wait.
        this.abortTransition();
        return;
      }
    }
    const lockedBuf = needsKeyLock && Boolean(key) && !keyLockFailed && this.keyLocked === job && job?.key === key ? job.buffer : null;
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
    /** Schedule a sweep through a permanently wired filter branch. Filter type itself
     * cannot be automated, so switching it on the shared deck filter would happen now,
     * not at t0, and audibly alter the outgoing track before the intended effect. */
    const sweep = (deck: ActiveDeckState, type: BiquadFilterType, from: number, to: number, t0: number, t1: number) => {
      const isHighpass = type === 'highpass';
      const branch = isHighpass ? deck.nodes.sweepHighpass : deck.nodes.sweepLowpass;
      const selected = isHighpass ? deck.nodes.sweepHighGain.gain : deck.nodes.sweepLowGain.gain;
      const other = isHighpass ? deck.nodes.sweepLowGain.gain : deck.nodes.sweepHighGain.gain;
      const start = Math.max(ctxNow, t0);
      const end = Math.max(start + 0.01, t1);
      branch.frequency.cancelScheduledValues(ctxNow);
      branch.frequency.setValueAtTime(from, ctxNow);
      branch.frequency.setValueAtTime(from, start);
      branch.frequency.exponentialRampToValueAtTime(to, end);
      deck.nodes.sweepDryGain.gain.cancelScheduledValues(ctxNow);
      selected.cancelScheduledValues(ctxNow);
      other.cancelScheduledValues(ctxNow);
      deck.nodes.sweepDryGain.gain.setValueAtTime(1, ctxNow);
      selected.setValueAtTime(0, ctxNow);
      other.setValueAtTime(0, ctxNow);
      deck.nodes.sweepDryGain.gain.setValueAtTime(1, start);
      selected.setValueAtTime(0, start);
      deck.nodes.sweepDryGain.gain.linearRampToValueAtTime(0, start + 0.01);
      selected.linearRampToValueAtTime(1, start + 0.01);
    };
    /** Loops a stretch of a song from one moment to another */
    const loopPlay = (
      buffer: AudioBuffer,
      deck: ActiveDeckState,
      fromSec: number,
      lengthSec: number,
      rate: number,
      t0: number,
      t1: number,
      allowHandoffOverlap = false
    ) => {
      const loopEnd = Math.min(buffer.duration, fromSec + lengthSec);
      const loopLength = loopEnd - fromSec;
      if (!Number.isFinite(rate) || rate <= 0 || loopLength <= 0 || t1 <= t0) return;
      const cycleDuration = loopLength / rate;
      if (!Number.isFinite(cycleDuration) || cycleDuration <= 0) return;
      // Pre-roll each cue and derive every gain/source timing value from the
      // shared pure helper. The browser regression imports this same helper.
      let cycleStart = t0;
      while (cycleStart < t1 - 1e-6) {
        const cycleEnd = Math.min(t1, cycleStart + cycleDuration);
        const envelope = buildLoopRollCycleEnvelope({
          fromSec, rate, cycleStart, cycleEnd, t0, t1, allowHandoffOverlap,
        });
        if (!envelope) break;
        const {
          sourceStart, sourceOffset, sourceDurationSec, fadeOutStart,
          fadeInDuration, fadeOutDuration, hasPreviousCycle,
          fadeInCurve, fadeOutCurve, handoffFadeInCurve,
        } = envelope;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(0, sourceStart);
        gainNode.gain.setValueCurveAtTime(
          hasPreviousCycle ? Float32Array.from(handoffFadeInCurve) : Float32Array.from(fadeInCurve),
          sourceStart,
          fadeInDuration
        );
        gainNode.gain.setValueCurveAtTime(Float32Array.from(fadeOutCurve), fadeOutStart, fadeOutDuration);
        // Match normal deck playback: feed both the full-band EQ path and the
        // dedicated low-frequency crossover path, otherwise loop effects lose bass.
        src.connect(gainNode);
        gainNode.connect(deck.nodes.low);
        gainNode.connect(deck.nodes.crossover);
        const managed = {
          source: src,
          gain: gainNode,
          deck,
          buffer,
          track: deck.track,
          offset: sourceOffset,
          rate,
          startAt: sourceStart,
          stopAt: cycleEnd,
        };
        src.onended = () => {
          src.disconnect();
          gainNode.disconnect();
          const index = this.loopSources.indexOf(managed);
          if (index >= 0) this.loopSources.splice(index, 1);
        };
        src.start(sourceStart, sourceOffset, sourceDurationSec);
        src.stop(cycleEnd);
        this.loopSources.push(managed);
        cycleStart = cycleEnd;
      }
    };
    /** The last bar of the old song, halved again and again between two moments */
    const tightenLoop = (from: number, to: number) => {
      const beat = outBeat.periodSec; // source-buffer seconds per beat
      // Use the rate at the future handoff, not the rate at planning time.
      // The outgoing deck may still be inside a scheduled pitch ramp.
      const rollRate = this.rateAt(outDeck, from);
      // A very short decoded buffer may not contain a 4-beat loop. Select
      // the longest supported musical cycle and keep its full range in-bounds.
      const maxLoopBeats = Math.min(4, outBuffer.duration / beat);
      const schedule = buildLoopRollSchedule(to - from, beat / rollRate, maxLoopBeats);
      if (schedule.length === 0) return; // leave the original deck playing safely
      const longestLoopSec = schedule[0].beats * beat;
      const maxLoopFrom = Math.max(0, outBuffer.duration - longestLoopSec);
      const loopFrom = Math.min(drumStart(fromTrack, startPos, beat), maxLoopFrom);
      const canOverlap = loopFrom / rollRate > 1e-6;
      schedule.forEach((stage, index) =>
        loopPlay(
          outBuffer,
          outDeck,
          loopFrom,
          stage.beats * beat,
          rollRate,
          from + stage.startOffsetSec,
          from + stage.endOffsetSec,
          canOverlap && index < schedule.length - 1
        )
      );
      // The original playback stops as the first complete loop cycle takes over.
      if (outDeck.source) {
        this.pendingLoopRollStop = { deck: outDeck, source: outDeck.source, stopAt: from };
        outDeck.source.stop(from);
      }
      outDeck.bassSource?.stop(from);
    };
    holdOut();

    if (tech === 'scratch_cut') {
      releaseSec = transientAt(inBuf, entrySec);
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - beatSec);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      this.fireScratchPattern(inBuf, releaseSec, fromTrack.bpm, plan.scratchPattern, Math.max(0.25, hitPoint - 0.04), lead);
      landAt(hitCtx);
    } else if (tech === 'backspin') {
      outDeck.nodes.gain.gain.setValueAtTime(outLevel * 0.24, now + 0.01);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      this.fireBackspinBuffer(outBuffer, Math.max(2, startPos), hitPoint, lead, outLevel * 0.24);
      landAt(hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.85, lead + hitPoint);
    } else if (tech === 'slip_roll') {
      // The record keeps playing. A drum hit repeats over the last bar, then both release on the 1.
      const rollFrom = Math.max(now, hitCtx - beatSec * 4);
      const slice = createForwardSlice(ctx, outBuffer, drumStart(fromTrack, startPos, outBeat.periodSec), outBeat.periodSec / 2);
      let cursor = rollFrom - now;
      while (cursor < hitPoint - 0.02) {
        const p = cursor / hitPoint;
        const div = p < 0.55 ? beatSec / 2 : p < 0.8 ? beatSec / 4 : beatSec / 8;
        const src = ctx.createBufferSource();
        src.buffer = slice;
        src.playbackRate.value = outRate;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.85 * outLevel, now + cursor);
        g.gain.setValueAtTime(0.0001, now + cursor + Math.min(div * 0.97, hitPoint - cursor));
        src.connect(g);
        g.connect(this.liveFilter!);
        this.trackTransient(src, [g]);
        src.start(now + cursor);
        src.stop(now + cursor + div);
        cursor += div;
      }
      outDeck.nodes.gain.gain.setValueAtTime(outLevel, hitCtx - 0.03);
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
      loopPlay(inBuf, inDeck, entrySec, loopSec, syncRate, now, half);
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
      // Route the tease through both branches of the incoming deck crossover.
      tease.connect(inDeck.nodes.low);
      tease.connect(inDeck.nodes.crossover);
      this.trackTransient(tease);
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
      try {
        outDeck.source?.stop(cut + 0.05);
      } catch {
        // already stopping
      }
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
        outDeck.source.playbackRate.cancelScheduledValues(ctxNow);
        outDeck.source.playbackRate.setValueAtTime(outRate, now);
        outDeck.source.playbackRate.exponentialRampToValueAtTime(0.05, hitCtx);
        if (outDeck.bassSource) {
          outDeck.bassSource.playbackRate.cancelScheduledValues(ctxNow);
          outDeck.bassSource.playbackRate.setValueAtTime(outRate, now);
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
      const echoDelaySec = resolveEchoDelaySeconds(newBeat, this.echoDivision);
      const echoSchedule = resolveEchoOutSchedule({
        now, contextNow: ctxNow, outgoingBeatSec: beatSec, incomingBeatSec: newBeat,
      });
      if (echoDelaySec === null || !echoSchedule) {
        this.abortTransition();
        this.setBanner('Echo-out unavailable — invalid timing');
        return;
      }
      const { throwAt, tailEnd: tail, feedbackHoldUntil, feedbackEnd, sendPeak, sendPeakAt, sendEnd } = echoSchedule;
      this.startDeckPlayback(inDeck, inBuf, toTrack, releaseSec, 1, false, 4, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, ctxNow);
      inDeck.nodes.bass.gain.setValueAtTime(1, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel * 0.6, now + 0.04);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, now + newBeat * 4);
      this.delayNode!.delayTime.setValueAtTime(echoDelaySec, throwAt);
      this.delayFeedback!.gain.setValueAtTime(this.echoFeedback, throwAt);
      // The shared transition setup schedules generic feedback=0.2 at now.
      // Reassert echo_out's intended feedback at transition start so that
      // generic automation cannot suppress the first two bars of the echo tail.
      this.delayFeedback!.gain.setValueAtTime(this.echoFeedback, now);
      this.delayFeedback!.gain.setValueAtTime(this.echoFeedback, feedbackHoldUntil);
      this.delayFeedback!.gain.linearRampToValueAtTime(feedbackEnd, tail);
      outDeck.nodes.delaySend.gain.setValueAtTime(0, throwAt);
      outDeck.nodes.delaySend.gain.linearRampToValueAtTime(sendPeak, sendPeakAt);
      outDeck.nodes.delaySend.gain.setValueAtTime(sendPeak, now);
      outDeck.nodes.delaySend.gain.linearRampToValueAtTime(0.0001, sendEnd);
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
      inDeck.nodes.lowCut.offset.cancelScheduledValues(now);
      const held = clash ? 600 : 200;
      inDeck.nodes.lowCut.offset.setValueAtTime(held, now);
      inDeck.nodes.lowCut.offset.setValueAtTime(held, Math.max(now, swap - barSec));
      inDeck.nodes.lowCut.offset.exponentialRampToValueAtTime(BASS_HZ, swap);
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
      try {
        outDeck.source?.stop(gone + 0.05);
      } catch {
        // already stopping
      }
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
      // Schedule the complete 4 -> 2 -> 1 -> 1/2 beat roll on the AudioContext
      // clock. Each segment is its own source, so loopEnd is configured before
      // start() and never mutated by a wall-clock callback during playback.
      // tightenLoop also schedules the original deck source to stop exactly as
      // the first roll segment begins; all roll sources are owned by loopSources
      // and are stopped by abortTransition().
      tightenLoop(now + rawDur / 2, hitCtx);
      startUnder();
      const swap = hitCtx;
      inDeck.nodes.gain.gain.linearRampToValueAtTime(inLevel, swap);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, now);
      inDeck.nodes.bass.gain.setValueAtTime(0.01, swap - beatSec);
      inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, swap + beatSec);
      endAfter = rawDur + beatSec;
    } else {
      // harmonic_fade / loop_bridge
      if (tech === 'loop_bridge' && outDeck.source) {
        if (!this.transitionLoopRestore || this.transitionLoopRestore.source !== outDeck.source) {
          this.transitionLoopRestore = {
            source: outDeck.source,
            loop: outDeck.source.loop,
            loopStart: outDeck.source.loopStart,
            loopEnd: outDeck.source.loopEnd,
          };
        }
        const loopFrom = drumStart(fromTrack, startPos, outBeat.periodSec);
        const loopLen = 4 * outBeat.periodSec;
        outDeck.source.loopStart = loopFrom;
        outDeck.source.loopEnd = Math.min(outBuffer.duration, loopFrom + loopLen);
        // Web Audio naturally plays from the current offset to loopEnd before
        // wrapping to loopStart. Enable looping now so a throttled UI timer cannot
        // miss the first boundary and let the outgoing track run past its loop.
        outDeck.source.loop = true;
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

    const finishAtCtx = this.transitionStartCtx + endAfter;
    this.transitionDurSec = endAfter;
    // Completion is gated only by AudioContext.currentTime. The task's
    // cancellable polling handle is cleared by abortTransition() and dispose().
    this.transitionTimer = scheduleAudioClockTask(
      finishAtCtx,
      () => ctx.currentTime,
      () => {
      this.stopDeckSource(outDeck);
      // The scheduled source now owns the AudioBuffer reference; the engine cache must not pin a second full-track copy.
      if (job && this.keyLocked === job) this.clearKeyLockJob();
      this.transitionLoopRestore = null;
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
      for (const band of [inDeck.nodes.low, inDeck.nodes.mid, inDeck.nodes.high]) {
        band.gain.cancelScheduledValues(t);
        band.gain.setValueAtTime(0, t);
      }
      inDeck.nodes.gain.gain.cancelScheduledValues(t);
      inDeck.nodes.gain.gain.setValueAtTime(inLevel, t);
      inDeck.gainValue = 1;
      inDeck.role = 'playing';
      inDeck.heardFromSec = this.getDeckPosition(inDeck);

      if (this.pendingLoopRollStop?.deck === outDeck) this.pendingLoopRollStop = null;
      this.activeDeckId = inDeck.id;
      this.transitionTargetTrackId = null;
      this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
      this.isTransitioning = false;
      this.restoreActiveDeckCrossfader(t);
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
      },
      (callback: () => void, delayMs: number) => window.setTimeout(callback, delayMs),
      (timerId: number) => window.clearTimeout(timerId)
    );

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
      echoDivision: this.echoDivision,
      echoFeedback: this.echoFeedback,
      loopRollRate: this.loopRollRate,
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
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    // Invalidate any transition awaiting an offline key-lock render. The render
    // itself may finish later, but it must not repopulate this engine's cache.
    this.generation += 1;
    this.clearKeyLockJob();
    this.keyLockFailure = null;
    this.stopLoopTicker();
    this.stopChopper(true);
    this.stopTransientSources();
    this.recorder?.dispose();
    this.recorder = null;
    this.clearScheduledTimers();
    this.stopLoopSources();
    if (this.scrubSource) {
      const source = this.scrubSource;
      source.onended = null;
      try { source.stop(); } catch { /* already ended */ }
      try { source.disconnect(); } catch { /* already disconnected */ }
      this.scrubSource = null;
    }
    if (this.scrubGain) {
      try { this.scrubGain.disconnect(); } catch { /* already disconnected */ }
      this.scrubGain = null;
    }
    if (this.scrubFilter) {
      try { this.scrubFilter.disconnect(); } catch { /* already disconnected */ }
      this.scrubFilter = null;
    }
    this.scrubFwdBuf = null;
    this.scrubRevBuf = null;
    this.pendingLoopRollStop = null;
    this.transitionLoopRestore = null;
    this.runningMix = null;
    if (this.bannerTimeout !== null) {
      window.clearTimeout(this.bannerTimeout);
      this.bannerTimeout = null;
    }
    for (const deck of [this.deckA, this.deckB]) {
      if (!deck) continue;
      this.stopDeckSource(deck);
      // Each deck owns a persistent ConstantSourceNode for its crossover
      // control. Stop it before disconnecting the complete deck graph; closing
      // the context alone does not run the node's onended cleanup callback.
      try { deck.nodes.lowCut.stop(); } catch { /* already stopped */ }
      for (const node of Object.values(deck.nodes)) {
        try { node.disconnect(); } catch { /* already disconnected */ }
      }
    }
    for (const node of this.outputGraphNodes) {
      try { node.disconnect(); } catch { /* already disconnected */ }
    }
    this.outputGraphNodes = [];
    this.deckA = null;
    this.deckB = null;
    this.liveFilter = null;
    this.compressor = null;
    this.masterGain = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.delayFilter = null;
    this.delayReturn = null;
    this.transportGate = null;
    this.reverbNode = null;
    this.reverbWet = null;
    this.bufferCache.clear();
    this.levels.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
