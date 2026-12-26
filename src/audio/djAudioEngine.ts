import { TECHNIQUES } from '../data/djCatalog';
import type {
  DeckSnapshot,
  EngineSnapshot,
  FxLayers,
  LengthMode,
  ScratchPattern,
  Track,
  TransitionPlan,
  TransitionTechnique,
} from '../types/dj';
import { analyzeAudioBuffer } from './audioAnalyzer';
import { loadAudioBlob, saveAudioBlob } from './audioStorage';
import { renderDemoTrack } from './demoSynth';

interface DeckNodes {
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  delaySend: GainNode;
  reverbSend: GainNode;
}

interface ActiveDeckState {
  id: 'A' | 'B';
  nodes: DeckNodes;
  source: AudioBufferSourceNode | null;
  buffer: AudioBuffer | null;
  track: Track | null;
  startedAtCtx: number;
  startOffset: number;
  playbackRate: number;
  isPlaying: boolean;
  isLooping: boolean;
  loopBars: number;
  gainValue: number;
  role: 'playing' | 'incoming' | 'outgoing' | 'idle';
  scratchToken: number;
}

export interface EngineCallbacks {
  onSnapshot: (snap: EngineSnapshot) => void;
  onTrackAdvanced: (fromTrackId: string, toTrackId: string, technique: TransitionTechnique) => void;
  onTrackWaveformReady: (trackId: string, peaks: number[], duration: number) => void;
  getNextTransitionPlan: (currentTrack: Track) => { nextTrack: Track; plan: TransitionPlan } | null;
  getLengthMode: () => LengthMode;
  getFxLayers: () => FxLayers;
}

function createReverbImpulse(ctx: AudioContext, seconds = 2.6, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = (Math.random() * 2 - 1) * env;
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

export class DjAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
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
  private initializing = false;
  private loadingLabel: string | null = null;
  private lastSnapshotTime = 0;
  private chopperTimer: number | null = null;

  // Virtual platter scrub state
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
    compressor.threshold.value = -8;
    compressor.knee.value = 10;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.9;

    // Shared tempo-synced Delay FX bus
    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = 0.375; // 3/4 beat @ 120 default
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'bandpass';
    delayFilter.frequency.value = 1600;
    delayFilter.Q.value = 0.65;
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

    liveFilter.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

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
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 210;
    low.gain.value = 0;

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

    const gain = ctx.createGain();
    gain.gain.value = id === 'A' ? 1 : 0;

    const delaySend = ctx.createGain();
    delaySend.gain.value = 0;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0;

    low.connect(mid);
    mid.connect(high);
    high.connect(filter);
    filter.connect(gain);
    gain.connect(this.liveFilter!);

    // Post-filter FX sends so echo/reverb tails persist cleanly when deck gain cuts!
    filter.connect(delaySend);
    delaySend.connect(this.delayNode!);
    filter.connect(reverbSend);
    reverbSend.connect(this.reverbNode!);

    return {
      id,
      nodes: { low, mid, high, filter, gain, delaySend, reverbSend },
      source: null,
      buffer: null,
      track: null,
      startedAtCtx: 0,
      startOffset: 0,
      playbackRate: 1,
      isPlaying: false,
      isLooping: false,
      loopBars: 4,
      gainValue: id === 'A' ? 1 : 0,
      role: 'idle',
      scratchToken: 0,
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
    const elapsed = Math.max(0, (this.ctx.currentTime - deck.startedAtCtx) * deck.playbackRate);
    const raw = deck.startOffset + elapsed;
    if (deck.isLooping && deck.track) {
      const barSec = (60 / deck.track.bpm) * 4;
      const loopLen = deck.loopBars * barSec;
      const loopOffset = ((raw - deck.startOffset) % loopLen + loopLen) % loopLen;
      return deck.startOffset + loopOffset;
    }
    return Math.min(deck.buffer.duration, Math.max(0, raw));
  }

  private resetDeckProcessing(deck: ActiveDeckState, targetGain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    deck.nodes.low.gain.cancelScheduledValues(now);
    deck.nodes.mid.gain.cancelScheduledValues(now);
    deck.nodes.high.gain.cancelScheduledValues(now);
    deck.nodes.filter.type = 'allpass';
    deck.nodes.filter.frequency.cancelScheduledValues(now);
    deck.nodes.filter.Q.value = 0.9;
    deck.nodes.low.gain.setValueAtTime(0, now);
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

  public async ensureBuffer(track: Track): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(track.id)) return this.bufferCache.get(track.id)!;
    const ctx = this.ensureContext();

    if (track.source === 'demo' && track.demoKey) {
      this.loadingLabel = `Synthesizing ${track.title}…`;
      this.emitSnapshot(true);
      await new Promise((r) => setTimeout(r, 12));
      const rendered = renderDemoTrack(ctx, track.demoKey);
      this.bufferCache.set(track.id, rendered.buffer);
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
      this.bufferCache.set(track.id, decoded);
      this.loadingLabel = null;
      return decoded;
    } catch {
      this.loadingLabel = null;
      return null;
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
      try {
        const rawBuf = await file.arrayBuffer();
        const copyForDb = rawBuf.slice(0);
        const decoded = await ctx.decodeAudioData(rawBuf);
        const analysis = analyzeAudioBuffer(decoded);
        const trackId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const parts = cleanName.split(' - ');
        const artist = parts.length > 1 ? parts[0].trim() : 'Local Library';
        const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : cleanName;

        const track: Track = {
          id: trackId,
          title: title || 'Untitled Track',
          artist,
          genre: 'Local File',
          source: 'local',
          duration: analysis.duration,
          bpm: analysis.bpm,
          musicalKey: analysis.musicalKey,
          energyScore: analysis.energyScore,
          cueInSec: analysis.cueInSec,
          dropSec: analysis.dropSec,
          breakdownSec: analysis.breakdownSec,
          outroStartSec: analysis.outroStartSec,
          waveformPeaks: analysis.waveformPeaks,
          createdAt: Date.now(),
        };

        this.bufferCache.set(trackId, decoded);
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
      src.loop = true;
      src.loopStart = safeOffset;
      src.loopEnd = Math.min(buffer.duration, safeOffset + barSec * loopBars);
    }
    src.connect(deck.nodes.low);
    src.start(startAt, safeOffset);

    deck.source = src;
    deck.buffer = buffer;
    deck.track = track;
    deck.startedAtCtx = startAt;
    deck.startOffset = safeOffset;
    deck.playbackRate = rate;
    deck.isPlaying = true;
    deck.isLooping = loop;
    deck.loopBars = loopBars;
  }

  private startLoopTicker(): void {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      if (now - this.lastSnapshotTime >= 50) {
        this.lastSnapshotTime = now;
        this.checkAutoTransition();
        this.emitSnapshot(false);
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoopTicker(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public async playTrack(track: Track, startSec = 0): Promise<void> {
    this.initializing = true;
    this.emitSnapshot(true);
    this.ensureContext();
    this.clearScheduledTimers();

    const buf = await this.ensureBuffer(track);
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

    this.resetDeckProcessing(active, 1);
    active.role = 'playing';
    this.startDeckPlayback(active, buf, track, startSec, 1, false);
    this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
    this.isPlaying = true;
    this.isTransitioning = false;
    this.activeTransition = null;
    this.activeTransitionLabel = null;

    // Pre-warm next track waveform & buffer silently
    const nextInfo = this.callbacks.getNextTransitionPlan(track);
    if (nextInfo) {
      void this.ensureBuffer(nextInfo.nextTrack);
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
    this.stopDeckSource(this.getOtherDeck());
    this.clearScheduledTimers();
    this.isTransitioning = false;
    this.isPlaying = false;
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
      this.resetDeckProcessing(active, 1);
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
      this.startDeckPlayback(active, active.buffer, active.track, clamped, active.playbackRate, false);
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
    if (active.isLooping && active.loopBars === bars) {
      this.startDeckPlayback(active, active.buffer, active.track, pos, active.playbackRate, false);
      this.activePad = null;
      this.setBanner('Loop released');
    } else {
      this.startDeckPlayback(active, active.buffer, active.track, pos, active.playbackRate, true, bars);
      this.activePad = `loop-${bars}`;
      this.setBanner(`Locked ${bars}-bar groove loop`);
    }
    this.emitSnapshot(true);
  }

  public setCrossfader(val: number): void {
    this.crossfader = Math.max(-1, Math.min(1, val));
    if (!this.ctx || !this.deckA || !this.deckB || this.isTransitioning) return;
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

  private triggerNoiseRiser(durSec: number, volume = 0.28): void {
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
    const now = ctx.currentTime;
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

  private triggerReverseSwell(durSec: number, volume = 0.32): void {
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
    const now = ctx.currentTime;
    g.gain.setValueAtTime(volume, now);
    g.gain.setValueAtTime(0.0001, now + durSec);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.liveFilter);
    src.start(now);
    src.stop(now + durSec + 0.04);
  }

  private triggerSnareRoll(bpm: number, durSec: number, volume = 0.34): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const beatSec = 60 / bpm;
    const noiseLen = Math.floor(ctx.sampleRate * 0.09);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.032));

    const now = ctx.currentTime;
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
    durationSec: number
  ): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const sliceDur = Math.min(0.45, Math.max(0.18, 60 / bpm));
    const fwd = createForwardSlice(ctx, buffer, startSec, sliceDur);
    const rev = createReversedSlice(ctx, buffer, startSec, sliceDur);
    const beat = 60 / bpm;

    const scheduleStroke = (offset: number, dur: number, isReverse: boolean, rate: number, gainPeak: number, clicks = 1) => {
      const t = ctx.currentTime + offset;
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
      hp.type = 'bandpass';
      hp.frequency.value = 1450;
      hp.Q.value = 0.65;

      src.connect(hp);
      hp.connect(g);
      g.connect(this.liveFilter!);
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

  private fireBackspinBuffer(buffer: AudioBuffer, fromSec: number, durSec: number): void {
    if (!this.ctx || !this.liveFilter) return;
    const ctx = this.ctx;
    const rev = createReversedSlice(ctx, buffer, Math.max(0, fromSec - 1.6), Math.min(1.6, fromSec || 1.2));
    const src = ctx.createBufferSource();
    src.buffer = rev;
    src.loop = true;

    const now = ctx.currentTime;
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
    g.connect(this.liveFilter);
    src.start(now);
    src.stop(now + durSec + 0.05);
  }

  // ---------- LIVE SEMI-AUTO FX PADS ----------

  public async triggerLiveFxPad(pad: 'echo_freeze' | 'fakeout_cut' | 'slip_roll' | 'stab' | 'chopper' | 'vinyl_brake_hold'): Promise<void> {
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer || !this.ctx || !this.isPlaying) return;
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
      active.nodes.gain.gain.linearRampToValueAtTime(1, now + beat * 1.3);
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
      active.nodes.gain.gain.setValueAtTime(1, now + dur);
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
        active.nodes.gain.gain.setValueAtTime(1, ctx.currentTime);
        this.activePad = null;
        this.setBanner('Chopper gate off');
      } else {
        this.activePad = 'chopper';
        let open = true;
        const stepMs = Math.max(55, (beat * 1000) / 4);
        this.chopperTimer = window.setInterval(() => {
          if (!this.ctx || !this.isPlaying) return;
          open = !open;
          active.nodes.gain.gain.setTargetAtTime(open ? 1 : 0.04, this.ctx.currentTime, 0.008);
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
      }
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
      active.nodes.gain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.03);
    }
    if (this.scrubGain && this.ctx) {
      this.scrubGain.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.02);
    }
    this.scrubSource = null;
  }

  // ---------- AUTO & ONE-TOUCH TRANSITION ENGINE ----------

  private getAutoTriggerSec(track: Track): number {
    const lengthMode = this.callbacks.getLengthMode();
    if (lengthMode === 'quick') {
      // Plays right through the drop (~18-24s total) for exciting continuous club energy
      return Math.min(track.duration - 6, Math.max(18, track.dropSec + 8));
    }
    if (lengthMode === 'radio') {
      return Math.min(track.duration - 5, Math.max(24, track.outroStartSec - 4));
    }
    return Math.max(track.outroStartSec, track.duration - 14);
  }

  private checkAutoTransition(): void {
    if (!this.isPlaying || this.isTransitioning) return;
    const active = this.getActiveDeck();
    if (!active?.track || !active.buffer) return;

    const pos = this.getDeckPosition(active);
    const triggerSec = this.getAutoTriggerSec(active.track);

    if (pos >= Math.max(8, triggerSec)) {
      const next = this.callbacks.getNextTransitionPlan(active.track);
      if (next) {
        void this.executeTransition(next.nextTrack, next.plan);
      } else {
        this.seekActiveDeck(0);
      }
    }
  }

  public async mixNowWith(
    overrideTechnique?: TransitionTechnique,
    scratchPattern?: ScratchPattern
  ): Promise<void> {
    const active = this.getActiveDeck();
    if (!active?.track) return;
    const next = this.callbacks.getNextTransitionPlan(active.track);
    if (!next) {
      this.setBanner('Add another song to mix into!');
      return;
    }

    const plan: TransitionPlan = overrideTechnique
      ? {
          ...next.plan,
          technique: overrideTechnique,
          bars: TECHNIQUES[overrideTechnique].defaultBars,
          scratchPattern: scratchPattern ?? next.plan.scratchPattern,
          entryPoint:
            overrideTechnique === 'drop_swap' ||
            overrideTechnique === 'fakeout_drop' ||
            overrideTechnique === 'double_drop'
              ? 'drop'
              : next.plan.entryPoint,
          fx: this.callbacks.getFxLayers(),
          isManualOverride: true,
        }
      : next.plan;

    await this.executeTransition(next.nextTrack, plan);
  }

  public async executeTransition(toTrack: Track, plan: TransitionPlan): Promise<void> {
    if (this.isTransitioning) return;
    const ctx = this.ensureContext();
    const outDeck = this.getActiveDeck();
    const inDeck = this.getOtherDeck();
    if (!outDeck.track || !outDeck.buffer) {
      await this.playTrack(toTrack, toTrack.cueInSec);
      return;
    }

    const inBuf = await this.ensureBuffer(toTrack);
    if (!inBuf) {
      this.setBanner(`Skipped ${toTrack.title} (audio unavailable)`);
      return;
    }

    this.clearScheduledTimers();
    this.isTransitioning = true;
    this.activeTransition = plan.technique;
    this.activeTransitionLabel = TECHNIQUES[plan.technique].label;

    const fromTrack = outDeck.track;
    const beatSec = 60 / fromTrack.bpm;
    const now = ctx.currentTime;
    const outPos = this.getDeckPosition(outDeck);

    // Cancel any leftover automation before scheduling fresh sample-accurate moves
    outDeck.nodes.gain.gain.cancelScheduledValues(now);
    outDeck.nodes.low.gain.cancelScheduledValues(now);
    outDeck.nodes.mid.gain.cancelScheduledValues(now);
    outDeck.nodes.filter.frequency.cancelScheduledValues(now);
    outDeck.nodes.delaySend.gain.cancelScheduledValues(now);
    outDeck.nodes.reverbSend.gain.cancelScheduledValues(now);

    const rawDur =
      plan.technique === 'scratch_cut' || plan.technique === 'backspin' || plan.technique === 'dub_brake' || plan.technique === 'vinyl_brake'
        ? Math.max(1.6, Math.min(2.8, beatSec * 4))
        : plan.technique === 'slip_roll' || plan.technique === 'echo_out'
        ? Math.max(1.8, Math.min(3.2, beatSec * 4))
        : plan.technique === 'fakeout_drop'
        ? Math.max(2.6, Math.min(4.0, beatSec * 6))
        : plan.technique === 'drop_swap' || plan.technique === 'spiral_riser' || plan.technique === 'space_drop'
        ? Math.max(2.8, Math.min(4.8, beatSec * 8))
        : plan.technique === 'double_drop'
        ? Math.max(5.5, Math.min(8.5, beatSec * 14))
        : Math.max(4.5, Math.min(8.0, beatSec * Math.min(16, plan.bars)));

    this.transitionStartCtx = now;
    this.transitionDurSec = rawDur;

    // Punchy drop cue for drop/scratch techniques so incoming songs hit with real energy
    const entrySec =
      plan.entryPoint === 'drop' ||
      ['drop_swap', 'fakeout_drop', 'double_drop', 'scratch_cut', 'backspin'].includes(plan.technique)
        ? Math.max(0, Math.min(toTrack.duration - 8, toTrack.dropSec - 0.04))
        : plan.entryPoint === 'beat1'
        ? Math.max(0, toTrack.cueInSec)
        : 0;

    // Always pull scratch slices from a loud, punchy section (drop onset), never quiet intro air
    const scratchSourceSec = Math.max(0, Math.min(inBuf.duration - 1, toTrack.dropSec));

    // Match incoming tempo cleanly during overlapping blends if within syncable range
    const rawRatio = fromTrack.bpm / Math.max(60, toTrack.bpm);
    const halfRatio = fromTrack.bpm / Math.max(60, toTrack.bpm * 2);
    const dblRatio = (fromTrack.bpm * 2) / Math.max(60, toTrack.bpm);
    const syncRate =
      Math.abs(1 - rawRatio) <= 0.1
        ? rawRatio
        : Math.abs(1 - halfRatio) <= 0.08
        ? halfRatio
        : Math.abs(1 - dblRatio) <= 0.08
        ? dblRatio
        : 1;

    outDeck.role = 'outgoing';
    inDeck.role = 'incoming';
    this.resetDeckProcessing(inDeck, 0);

    // Configure tempo-synced delay
    this.delayNode!.delayTime.cancelScheduledValues(now);
    this.delayNode!.delayTime.setValueAtTime(Math.min(1.5, beatSec * 0.75), now);
    this.delayFeedback!.gain.cancelScheduledValues(now);
    this.delayFeedback!.gain.setValueAtTime(0.58, now);

    // Optional studio FX enhancers scheduled directly on the Web Audio clock
    if (plan.fx.riserRoll && ['drop_swap', 'fakeout_drop', 'spiral_riser', 'slip_roll'].includes(plan.technique)) {
      this.triggerNoiseRiser(rawDur * 0.78, 0.28);
      this.triggerSnareRoll(fromTrack.bpm, rawDur * 0.68, 0.26);
    }
    if (plan.fx.reverseSwell && ['drop_swap', 'space_drop', 'backspin', 'fakeout_drop'].includes(plan.technique)) {
      this.triggerReverseSwell(Math.min(1.5, rawDur * 0.48), 0.3);
    }

    const tech = plan.technique;
    const hitPoint =
      tech === 'fakeout_drop'
        ? rawDur * 0.76
        : tech === 'drop_swap'
        ? rawDur * 0.7
        : tech === 'scratch_cut' || tech === 'backspin' || tech === 'dub_brake' || tech === 'vinyl_brake' || tech === 'slip_roll'
        ? rawDur * 0.82
        : rawDur * 0.5;
    const hitCtx = now + hitPoint;

    if (tech === 'scratch_cut') {
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.14, now + rawDur * 0.16);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      this.fireScratchPattern(inBuf, scratchSourceSec, fromTrack.bpm, plan.scratchPattern, hitPoint);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.75, hitPoint);
      this.setBanner(`Scratch Cut (${plan.scratchPattern}) → ${toTrack.title}`);
    } else if (tech === 'backspin') {
      outDeck.nodes.gain.gain.setValueAtTime(0.24, now);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      const backspinFrom = outPos > 2 ? outPos : Math.min(outDeck.buffer.duration - 0.5, fromTrack.dropSec + 2);
      this.fireBackspinBuffer(outDeck.buffer, backspinFrom, hitPoint);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.85, hitPoint);
      this.setBanner(`Backspin Rewind → ${toTrack.title}`);
    } else if (tech === 'slip_roll') {
      // Grab punchy section if current position is near quiet intro/outro
      const sliceAt = outPos < 6 || outPos > fromTrack.outroStartSec ? fromTrack.dropSec : outPos;
      const slice = createForwardSlice(ctx, outDeck.buffer, Math.max(0, sliceAt), beatSec * 0.5);
      let cursor = 0;
      while (cursor < hitPoint) {
        const p = cursor / hitPoint;
        const div = p < 0.35 ? beatSec / 2 : p < 0.7 ? beatSec / 4 : beatSec / 8;
        const src = ctx.createBufferSource();
        src.buffer = slice;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.95, now + cursor);
        g.gain.setValueAtTime(0.0001, now + cursor + Math.min(div * 0.9, hitPoint - cursor));
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(120 + p * 1800, now + cursor);
        src.connect(hp);
        hp.connect(g);
        g.connect(this.liveFilter!);
        src.start(now + cursor);
        src.stop(now + cursor + div);
        cursor += div;
      }
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.8, hitPoint);
      this.setBanner(`Slip Roll 1/4→1/32 → ${toTrack.title}`);
    } else if (tech === 'fakeout_drop') {
      const blackoutStart = now + rawDur * 0.48;
      outDeck.nodes.filter.type = 'highpass';
      outDeck.nodes.filter.frequency.setValueAtTime(100, now);
      outDeck.nodes.filter.frequency.exponentialRampToValueAtTime(3600, blackoutStart);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, blackoutStart);
      outDeck.nodes.reverbSend.gain.setValueAtTime(0.55, blackoutStart - 0.14);
      outDeck.nodes.reverbSend.gain.exponentialRampToValueAtTime(0.0001, blackoutStart + 0.32);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      this.triggerSubBoom(1.0, hitPoint);
      this.setBanner(`Fake-Out Silence Drop → ${toTrack.title}`);
    } else if (tech === 'drop_swap') {
      outDeck.nodes.filter.type = 'highpass';
      outDeck.nodes.filter.frequency.setValueAtTime(90, now);
      outDeck.nodes.filter.frequency.exponentialRampToValueAtTime(2800, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.88, hitPoint);
      this.setBanner(`Drop Swap → ${toTrack.title}`);
    } else if (tech === 'spiral_riser') {
      this.delayFeedback!.gain.setValueAtTime(0.76, now);
      this.delayNode!.delayTime.setValueAtTime(beatSec * 0.5, now);
      this.delayNode!.delayTime.exponentialRampToValueAtTime(Math.max(0.075, beatSec * 0.16), hitCtx);
      outDeck.nodes.delaySend.gain.setValueAtTime(0.24, now);
      outDeck.nodes.delaySend.gain.linearRampToValueAtTime(0.95, hitCtx - 0.08);
      outDeck.nodes.delaySend.gain.setValueAtTime(0.0001, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, hitCtx);
      this.triggerNoiseRiser(hitPoint, 0.34);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.8, hitPoint);
      this.setBanner(`Spiral Riser Combo → ${toTrack.title}`);
    } else if (tech === 'space_drop') {
      outDeck.nodes.filter.type = 'highpass';
      outDeck.nodes.filter.frequency.setValueAtTime(90, now);
      outDeck.nodes.filter.frequency.exponentialRampToValueAtTime(2200, now + rawDur * 0.72);
      outDeck.nodes.reverbSend.gain.setValueAtTime(0.15, now);
      outDeck.nodes.reverbSend.gain.linearRampToValueAtTime(0.95, now + rawDur * 0.4);
      outDeck.nodes.reverbSend.gain.exponentialRampToValueAtTime(0.0001, now + rawDur);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.exponentialRampToValueAtTime(0.0001, now + rawDur * 0.72);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, now + rawDur * 0.25);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now + rawDur * 0.25);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(1, now + rawDur * 0.78);
      this.setBanner(`Space Drop Combo → ${toTrack.title}`);
    } else if (tech === 'dub_brake' || tech === 'vinyl_brake') {
      if (tech === 'dub_brake') {
        this.delayFeedback!.gain.setValueAtTime(0.7, now);
        outDeck.nodes.delaySend.gain.setValueAtTime(0.88, now);
        outDeck.nodes.delaySend.gain.exponentialRampToValueAtTime(0.0001, now + rawDur);
      }
      if (outDeck.source) {
        outDeck.source.playbackRate.cancelScheduledValues(now);
        outDeck.source.playbackRate.setValueAtTime(1, now);
        outDeck.source.playbackRate.exponentialRampToValueAtTime(0.05, hitCtx);
      }
      outDeck.nodes.filter.type = 'lowpass';
      outDeck.nodes.filter.frequency.setValueAtTime(16000, now);
      outDeck.nodes.filter.frequency.exponentialRampToValueAtTime(240, hitCtx);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.setValueAtTime(0.0001, hitCtx);
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, hitCtx);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, hitCtx);
      if (plan.fx.subBoom) this.triggerSubBoom(0.82, hitPoint);
      this.setBanner(`${tech === 'dub_brake' ? 'Dub Echo Brake' : 'Vinyl Brake'} → ${toTrack.title}`);
    } else if (tech === 'echo_out') {
      this.delayFeedback!.gain.setValueAtTime(0.68, now);
      outDeck.nodes.delaySend.gain.setValueAtTime(0.95, now);
      outDeck.nodes.delaySend.gain.exponentialRampToValueAtTime(0.0001, now + rawDur);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.exponentialRampToValueAtTime(0.0001, now + rawDur * 0.28);
      const dropAt = now + rawDur * 0.42;
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, 1, false, 4, dropAt);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.setValueAtTime(1, dropAt);
      this.setBanner(`Echo-Out Reset → ${toTrack.title}`);
    } else if (tech === 'double_drop') {
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, syncRate, false, 4, now);
      inDeck.nodes.low.gain.setValueAtTime(-24, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(0.92, now + rawDur * 0.22);
      outDeck.nodes.mid.gain.setValueAtTime(-4, now);
      outDeck.nodes.low.gain.setValueAtTime(0, now + rawDur * 0.48);
      outDeck.nodes.low.gain.linearRampToValueAtTime(-24, now + rawDur * 0.52);
      inDeck.nodes.low.gain.setValueAtTime(-24, now + rawDur * 0.48);
      inDeck.nodes.low.gain.linearRampToValueAtTime(0, now + rawDur * 0.52);
      outDeck.nodes.gain.gain.setValueAtTime(0.92, now + rawDur * 0.62);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, now + rawDur);
      inDeck.nodes.gain.gain.setValueAtTime(0.92, now + rawDur * 0.62);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(1, now + rawDur);
      if (inDeck.source && syncRate !== 1) {
        inDeck.source.playbackRate.setValueAtTime(syncRate, now + rawDur * 0.68);
        inDeck.source.playbackRate.linearRampToValueAtTime(1, now + rawDur);
      }
      this.triggerSubBoom(0.75, 0);
      this.setBanner(`Double-Drop Mashup (${syncRate !== 1 ? 'BPM synced' : 'locked'}) → ${toTrack.title}`);
    } else if (tech === 'bass_swap') {
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, syncRate, false, 4, now);
      inDeck.nodes.low.gain.setValueAtTime(-26, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(1, now + rawDur * 0.46);
      outDeck.nodes.low.gain.setValueAtTime(0, now + rawDur * 0.49);
      outDeck.nodes.low.gain.setValueAtTime(-26, now + rawDur * 0.5);
      inDeck.nodes.low.gain.setValueAtTime(-26, now + rawDur * 0.49);
      inDeck.nodes.low.gain.setValueAtTime(0, now + rawDur * 0.5);
      outDeck.nodes.gain.gain.setValueAtTime(1, now + rawDur * 0.5);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, now + rawDur);
      if (inDeck.source && syncRate !== 1) {
        inDeck.source.playbackRate.setValueAtTime(syncRate, now + rawDur * 0.72);
        inDeck.source.playbackRate.linearRampToValueAtTime(1, now + rawDur);
      }
      this.setBanner(`Bass Swap Blend → ${toTrack.title}`);
    } else {
      // harmonic_fade / loop_bridge
      if (tech === 'loop_bridge') {
        const loopAt = outPos < 4 ? fromTrack.dropSec : outPos;
        this.startDeckPlayback(outDeck, outDeck.buffer, fromTrack, loopAt, 1, true, 4, now);
      }
      this.startDeckPlayback(inDeck, inBuf, toTrack, entrySec, syncRate, false, 4, now);
      inDeck.nodes.gain.gain.setValueAtTime(0.0001, now);
      inDeck.nodes.gain.gain.linearRampToValueAtTime(1, now + rawDur);
      outDeck.nodes.gain.gain.setValueAtTime(1, now);
      outDeck.nodes.gain.gain.linearRampToValueAtTime(0.0001, now + rawDur);
      if (inDeck.source && syncRate !== 1) {
        inDeck.source.playbackRate.setValueAtTime(syncRate, now + rawDur * 0.7);
        inDeck.source.playbackRate.linearRampToValueAtTime(1, now + rawDur);
      }
      this.setBanner(`${TECHNIQUES[tech].label} → ${toTrack.title}`);
    }

    this.transitionTimer = window.setTimeout(() => {
      this.stopDeckSource(outDeck);
      this.resetDeckProcessing(outDeck, 0);
      outDeck.role = 'idle';
      outDeck.isLooping = false;

      if (inDeck.source && this.ctx) {
        inDeck.source.playbackRate.cancelScheduledValues(this.ctx.currentTime);
        inDeck.source.playbackRate.setValueAtTime(1, this.ctx.currentTime);
      }
      inDeck.playbackRate = 1;
      if (this.ctx) {
        inDeck.nodes.low.gain.setValueAtTime(0, this.ctx.currentTime);
        inDeck.nodes.mid.gain.setValueAtTime(0, this.ctx.currentTime);
        inDeck.nodes.high.gain.setValueAtTime(0, this.ctx.currentTime);
        inDeck.nodes.gain.gain.setValueAtTime(1, this.ctx.currentTime);
      }
      inDeck.gainValue = 1;
      inDeck.role = 'playing';

      this.activeDeckId = inDeck.id;
      this.crossfader = this.activeDeckId === 'A' ? -1 : 1;
      this.isTransitioning = false;
      this.activeTransition = null;
      this.activeTransitionLabel = null;
      this.callbacks.onTrackAdvanced(fromTrack.id, toTrack.id, plan.technique);

      // Pre-warm following track
      const following = this.callbacks.getNextTransitionPlan(toTrack);
      if (following) void this.ensureBuffer(following.nextTrack);

      this.emitSnapshot(true);
    }, rawDur * 1000 + 40);

    this.emitSnapshot(true);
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
    if (active?.track && active.buffer && this.isPlaying && !this.isTransitioning) {
      const triggerSec = this.getAutoTriggerSec(active.track);
      const rem = Math.max(0, triggerSec - this.getDeckPosition(active));
      countdownSec = rem;
      countdownBars = Math.max(0, Math.ceil(rem / ((60 / active.track.bpm) * 4)));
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
    if (this.deckA) this.stopDeckSource(this.deckA);
    if (this.deckB) this.stopDeckSource(this.deckB);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
