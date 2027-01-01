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

let latest: EngineSnapshot | null = null;
const engine = new DjAudioEngine({
  onSnapshot: (snapshot) => { latest = snapshot; },
  onTrackAdvanced: () => {},
  onTrackWaveformReady: () => {},
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => {},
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
