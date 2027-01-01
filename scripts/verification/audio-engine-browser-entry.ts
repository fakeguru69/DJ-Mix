import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import type { EngineSnapshot, Track } from '../../src/types/dj';

declare global {
  interface Window {
    __DJ_ENGINE_TEST__?: { status: 'running' | 'passed' | 'failed'; details: string[]; error?: string };
  }
}

const details: string[] = [];
const report = (status: 'running' | 'passed' | 'failed', error?: string) => {
  window.__DJ_ENGINE_TEST__ = { status, details: [...details], ...(error ? { error } : {}) };
  const output = document.querySelector('#result');
  if (output) output.textContent = JSON.stringify(window.__DJ_ENGINE_TEST__, null, 2);
};
const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  details.push(message);
  report('running');
};
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const track: Track = {
  id: 'browser-engine-demo-a',
  title: 'Browser Engine Demo A',
  artist: 'Verification Fixture',
  genre: 'House',
  source: 'demo',
  demoKey: 'deephouse',
  duration: 61.94,
  bpm: 124,
  musicalKey: '8A',
  energyScore: 0.65,
  cueInSec: 0,
  dropSec: 15.48,
  breakdownSec: 30.97,
  outroStartSec: 46.45,
  waveformPeaks: [],
  createdAt: 1,
};

const nextTrack: Track = { ...track, id: 'browser-engine-demo-b', title: 'Browser Engine Demo B', demoKey: 'techhouse', musicalKey: '9A' };

let latest: EngineSnapshot | null = null;
let advancedCount = 0;
let capturedContext: AudioContext | null = null;
const engine = new DjAudioEngine({
  onSnapshot: (snapshot) => { latest = snapshot; },
  onTrackAdvanced: () => { advancedCount += 1; },
  onTrackWaveformReady: () => {},
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => {},
}, () => {
  const AudioCtx = window.AudioContext;
  capturedContext = new AudioCtx();
  return capturedContext;
});

async function run() {
  try {
    await engine.playTrack(track);
    await wait(100);
    assert(Boolean(latest?.isPlaying), 'real engine reports playing after demo buffer playback');
    assert(latest?.deckA.trackId === track.id || latest?.deckB.trackId === track.id,
      'real engine snapshot identifies the active demo track');

    engine.pause();
    await wait(30);
    assert(latest?.isPlaying === false, 'pause updates the real engine snapshot');

    await engine.togglePlay(null);
    await wait(50);
    assert(Boolean(latest?.isPlaying), 'togglePlay resumes the retained real deck buffer');

    engine.seekActiveDeck(8);
    await wait(30);
    const active = latest?.activeDeck === 'A' ? latest?.deckA : latest?.deckB;
    assert(Boolean(active && active.positionSec >= 7.5 && active.positionSec < 10),
      'seek restarts the active deck near the requested eight-second position');

    engine.pause();
    await engine.playTrack(track);
    const transitionPlan = {
      fromTrackId: track.id, toTrackId: nextTrack.id, technique: 'phrase_cut' as const,
      bars: 1 as const, mixOutSec: 1.2, mixInSec: 0, syncRate: 1, punch: false,
      midCutDb: 0, showcase: false, scratchPattern: 'baby' as const, entryPoint: 'auto' as const,
      fx: { riserRoll: false, subBoom: false, reverseSwell: false }, reason: 'browser lifecycle fixture',
      isManualOverride: true, bpmRatio: 1, harmonicLabel: 'compatible',
      check: { verdict: 'works' as const, items: [], penalty: 0 },
      cueShift: { applied: 0, canEarlier: false, canLater: false },
      inShift: { applied: 0, canEarlier: false, canLater: false }, alternatives: [],
    };
    await engine.executeTransition(nextTrack, transitionPlan, 1.2);
    assert(Boolean(engine.getRunningMix()), 'real engine schedules a public-API phrase-cut transition');
    assert(Boolean(capturedContext), 'test factory captures the engine-owned AudioContext');
    const ctx = capturedContext!;
    await ctx.suspend();
    const handoffsBeforeResume = advancedCount;
    await wait(2300);
    assert(advancedCount === handoffsBeforeResume, 'suspended AudioContext does not complete transition on wall-clock time');
    assert(latest?.isTransitioning === true, 'transition remains active while the audio clock is suspended');
    await ctx.resume();
    await wait(6500);
    assert(advancedCount === 1, 'resumed audio clock completes the transition exactly once');
    assert(latest?.activeDeck === 'B' && latest?.deckB.trackId === nextTrack.id,
      'real engine snapshot hands active deck ownership to incoming track');

    engine.pause();
    engine.dispose();
    await wait(30);
    assert(latest?.isPlaying === false, 'engine pause and disposal complete without a late playing snapshot');
    report('passed');
  } catch (error) {
    report('failed', error instanceof Error ? error.stack ?? error.message : String(error));
  } finally {
    engine.dispose();
  }
}

report('running');
void run();
