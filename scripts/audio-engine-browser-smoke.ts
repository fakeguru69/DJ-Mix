import { DjAudioEngine, type EngineCallbacks } from '../src/audio/djAudioEngine';
import { ANALYSIS_VERSION } from '../src/audio/audioAnalyzer';
import { fitLocalBeat } from '../src/audio/alignment';
import type { EngineSnapshot, Track, TransitionPlan } from '../src/types/dj';

declare global {
  interface Window {
    __audioSmokeResult?: {
      ok: boolean;
      contextState: string;
      isPlaying: boolean;
      peak: number;
      filterValue: number;
      transitionCompleted?: boolean;
      transitionExecutionMs?: number;
      outgoingPosition?: number;
      snapshotPosition?: number;
      outgoingRateAtTransition?: number;
      fitLocalBeatMs?: number;
      error?: string;
    };
  }
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const track: Track = {
  id: 'browser-audio-smoke',
  title: 'Browser Audio Smoke',
  artist: 'Test Fixture',
  genre: 'house',
  source: 'demo',
  demoKey: 'deephouse',
  duration: 120,
  bpm: 120,
  musicalKey: '8A',
  energyScore: 0.65,
  cueInSec: 0,
  dropSec: 32,
  breakdownSec: 64,
  outroStartSec: 96,
  waveformPeaks: [],
  createdAt: Date.now(),
  analysisVersion: ANALYSIS_VERSION,
  gainTrim: 1,
};

let engine: DjAudioEngine | null = null;
let latestSnapshot: EngineSnapshot | null = null;

const callbacks: EngineCallbacks = {
  onSnapshot: (snapshot) => { latestSnapshot = snapshot; },
  onTrackAdvanced: () => undefined,
  onTrackWaveformReady: () => undefined,
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => undefined,
};

async function runAudioSmoke(): Promise<void> {
  const output = document.querySelector<HTMLPreElement>('#result');
  try {
    engine = new DjAudioEngine(callbacks);
    await engine.playTrack(track, 0);
    const internals = engine as unknown as {
      ctx: AudioContext | null;
      masterGain: GainNode | null;
    };
    const ctx = internals.ctx;
    const masterGain = internals.masterGain;
    if (!ctx || !masterGain || !latestSnapshot?.isPlaying) {
      throw new Error('Engine did not start the synthetic demo track');
    }
    await ctx.resume();

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    const silentTap = ctx.createGain();
    silentTap.gain.value = 0;
    masterGain.connect(analyser);
    analyser.connect(silentTap);
    silentTap.connect(ctx.destination);

    engine.setLiveFilter(-0.65);
    await wait(80);
    engine.setLiveFilter(0.65);
    await wait(80);
    engine.setLiveFilter(0);
    engine.setCrossfader(-1);
    await engine.triggerLiveFxPad('slip_roll');
    await wait(1100);
    await engine.triggerLiveFxPad('vinyl_brake_hold');
    await wait(1200);
    engine.toggleLoop(4);
    await wait(120);
    engine.toggleLoop(4);
    engine.pause();
    await engine.togglePlay(null);
    const resumedContext = (engine as unknown as { ctx: AudioContext | null }).ctx;
    if (resumedContext) await resumedContext.resume();
    await wait(180);

    const nextTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-next',
      title: 'Browser Audio Smoke Next',
      demoKey: 'techhouse',
      bpm: 120,
      createdAt: Date.now() + 1,
    };
    // Match production's prewarm behavior: do not let demo synthesis delay the planned mix.
    await engine.ensureBuffer(nextTrack);
    const beforeTransition = latestSnapshot;
    if (!beforeTransition) throw new Error('No engine snapshot before transition');
    const engineInternals = engine as unknown as {
      ctx: AudioContext | null;
      generation: number;
      deckA: unknown;
      deckB: unknown;
      activeDeckId: 'A' | 'B';
      rateAt: (deck: unknown, at: number) => number;
      getDeckPosition: (deck: unknown) => number;
      bufferCache: Map<string, AudioBuffer>;
    };
    const outgoingDeckState = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const outgoingPosition = engineInternals.getDeckPosition(outgoingDeckState);
    const snapshotPosition = beforeTransition.activeDeck === 'A'
      ? beforeTransition.deckA.positionSec
      : beforeTransition.deckB.positionSec;
    const cache = engineInternals.bufferCache;
    const outgoingBuffer = cache.get(track.id);
    if (!outgoingBuffer) throw new Error('Outgoing demo buffer missing from cache');
    const fitStartedAt = performance.now();
    fitLocalBeat(outgoingBuffer, outgoingPosition + 0.4, 60 / track.bpm);
    const fitLocalBeatMs = performance.now() - fitStartedAt;
    const plan: TransitionPlan = {
      fromTrackId: track.id,
      toTrackId: nextTrack.id,
      technique: 'phrase_cut',
      bars: 1,
      mixOutSec: outgoingPosition + 0.4,
      mixInSec: 0,
      syncRate: 1,
      punch: false,
      midCutDb: 0,
      showcase: false,
      scratchPattern: 'stab',
      entryPoint: 'beat1',
      fx: { riserRoll: false, subBoom: false, reverseSwell: false },
      reason: 'Chromium smoke transition',
      isManualOverride: true,
      bpmRatio: 1,
      harmonicLabel: 'same',
      check: { verdict: 'works', items: [], penalty: 0 },
      cueShift: { applied: 0, canEarlier: false, canLater: false },
      inShift: { applied: 0, canEarlier: false, canLater: false },
      alternatives: [],
    };
    const transitionContext = engineInternals.ctx;
    const contextTimeAtTransition = transitionContext?.currentTime ?? 0;
    const outgoingRateAtTransition = transitionContext ? engineInternals.rateAt(outgoingDeckState, contextTimeAtTransition) : 1;
    const generationAtTransition = engineInternals.generation;
    const executionStartedAt = performance.now();
    await engine.executeTransition(nextTrack, plan, outgoingPosition + 0.4);
    const transitionExecutionMs = performance.now() - executionStartedAt;
    if (transitionContext) await transitionContext.resume();
    let transitionCompleted = false;
    for (let i = 0; i < 80; i++) {
      const snapshot = latestSnapshot;
      const active = snapshot?.activeDeck === 'A' ? snapshot.deckA : snapshot?.deckB;
      if (snapshot && !snapshot.isTransitioning && active?.trackId === nextTrack.id) {
        transitionCompleted = true;
        break;
      }
      await wait(100);
    }
    if (!transitionCompleted) {
      const debugContext = (engine as unknown as { ctx: AudioContext | null }).ctx;
      throw new Error(`Production phrase-cut transition did not complete: ${JSON.stringify({
        snapshot: latestSnapshot,
        contextState: debugContext?.state,
        contextTimeAtTransition,
        contextTime: debugContext?.currentTime,
        transitionExecutionMs,
        fitLocalBeatMs,
        outgoingPosition,
        snapshotPosition,
        outgoingRateAtTransition,
        transitionStartCtx: (engine as unknown as { transitionStartCtx: number }).transitionStartCtx,
        transitionDurSec: (engine as unknown as { transitionDurSec: number }).transitionDurSec,
        generationAtTransition,
        generationNow: (engine as unknown as { generation: number }).generation,
        transitionTimer: (engine as unknown as { transitionTimer: number | null }).transitionTimer,
      })}`);
    }

    const samples = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let i = 0; i < 5; i++) {
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      await wait(60);
    }
    const contextState = ctx.state;
    const snapshot = latestSnapshot;
    const ok = transitionCompleted && contextState === 'running' && Boolean(snapshot?.isPlaying) && Number.isFinite(peak) && peak > 1e-6;
    window.__audioSmokeResult = {
      ok,
      contextState,
      isPlaying: Boolean(snapshot?.isPlaying),
      peak,
      filterValue: snapshot?.filterValue ?? 0,
      transitionCompleted,
      transitionExecutionMs,
      fitLocalBeatMs,
      outgoingPosition,
      snapshotPosition,
      outgoingRateAtTransition,
    };
    if (output) output.textContent = JSON.stringify(window.__audioSmokeResult, null, 2);
  } catch (error) {
    window.__audioSmokeResult = {
      ok: false,
      contextState: 'unknown',
      isPlaying: Boolean(latestSnapshot?.isPlaying),
      peak: 0,
      filterValue: latestSnapshot?.filterValue ?? 0,
      error: error instanceof Error ? error.message : String(error),
    };
    if (output) output.textContent = JSON.stringify(window.__audioSmokeResult, null, 2);
  } finally {
    engine?.dispose();
    engine = null;
  }
}

document.querySelector('#run-audio-smoke')?.addEventListener('click', () => {
  void runAudioSmoke();
});
