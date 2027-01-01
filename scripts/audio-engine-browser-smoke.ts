import { DjAudioEngine, type EngineCallbacks } from '../src/audio/djAudioEngine';
import { ANALYSIS_VERSION } from '../src/audio/audioAnalyzer';
import type { EngineSnapshot, Track } from '../src/types/dj';

declare global {
  interface Window {
    __audioSmokeResult?: {
      ok: boolean;
      contextState: string;
      isPlaying: boolean;
      peak: number;
      filterValue: number;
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
    await wait(180);

    const samples = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let i = 0; i < 5; i++) {
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      await wait(60);
    }
    const contextState = ctx.state;
    const snapshot = latestSnapshot;
    const ok = contextState === 'running' && Boolean(snapshot?.isPlaying) && Number.isFinite(peak) && peak > 1e-6;
    window.__audioSmokeResult = {
      ok,
      contextState,
      isPlaying: Boolean(snapshot?.isPlaying),
      peak,
      filterValue: snapshot?.filterValue ?? 0,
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
