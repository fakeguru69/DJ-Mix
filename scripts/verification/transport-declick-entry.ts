// Renders the production DjAudioEngine offline with a steady 1 kHz tone on both decks, then pauses,
// seeks, resumes or cancels part-way and measures the master output around that moment.
import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import { ANALYSIS_VERSION } from '../../src/audio/audioAnalyzer';

const RATE = Number(new URLSearchParams(location.search).get('rate') || 44100);
const LEN = 22;
const base: any = { title: 'A', artist: 'x', genre: 'House', source: 'demo', demoKey: 'deephouse', duration: 60, bpm: 124,
  musicalKey: '8A', energyScore: .65, cueInSec: 0, dropSec: 15.48, breakdownSec: 30.97, outroStartSec: 46.45,
  waveformPeaks: [], createdAt: 1, id: 'a', gainTrim: 1, analysisVersion: ANALYSIS_VERSION };
const plan = (technique: string): any => ({ fromTrackId: 'a', toTrackId: 'b', technique, bars: 4, mixOutSec: 8, mixInSec: 0, syncRate: 1,
  punch: false, midCutDb: 0, showcase: false, scratchPattern: 'baby', entryPoint: 'auto', fx: { riserRoll: false, subBoom: false, reverseSwell: false },
  reason: '', isManualOverride: true, bpmRatio: 1, harmonicLabel: '', check: { verdict: 'works', items: [], penalty: 0 },
  cueShift: { applied: 0 }, inShift: { applied: 0 }, alternatives: [] });

type Action = 'pause' | 'seek' | 'abort' | 'resume';

(window as any).run = async ({ technique, action, at }: { technique: string | null; action: Action; at: number }) => {
  const ctx = new OfflineAudioContext(2, RATE * LEN, RATE);
  const engine: any = new DjAudioEngine({ onSnapshot: () => {}, onTrackAdvanced: () => {}, onTrackWaveformReady: () => {},
    getNextTransitionPlan: () => null, onTrackAnalyzed: () => {} }, () => ctx as any);
  // The engine asks a suspended context to resume, which an offline render rejects before it starts.
  const resume = ctx.resume.bind(ctx);
  ctx.resume = () => Promise.resolve();
  engine.ensureContext();
  const tone = ctx.createBuffer(2, RATE * 60, RATE);
  for (let c = 0; c < 2; c++) { const d = tone.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = .2 * Math.sin(2 * Math.PI * 1000 * i / RATE); }
  engine.bufferCache.set('a', tone);
  engine.bufferCache.set('b', tone);
  await engine.playTrack({ ...base });
  let t = at;
  if (technique) {
    await engine.executeTransition({ ...base, id: 'b', title: 'B', demoKey: 'techhouse' }, plan(technique), 4);
    if (!engine.isTransitioning) throw new Error(`${technique} did not start`);
    t = engine.transitionStartCtx + engine.transitionDurSec * at;
  }
  const step = (when: number, fn: () => unknown) => ctx.suspend(when).then(async () => { await fn(); void resume(); });
  let measureAt = t;
  if (action === 'resume') {
    step(t, () => engine.pause());
    measureAt = t + 1;
    step(measureAt, () => { void engine.togglePlay(null); });
  } else {
    step(t, () => action === 'pause' ? engine.pause() : action === 'seek' ? engine.seekActiveDeck(20) : engine.abortTransition());
  }
  const out = (await ctx.startRendering()).getChannelData(0);
  const span = (a: number, z: number) => [Math.max(1, Math.round(a * RATE)), Math.min(out.length - 1, Math.round(z * RATE))];
  // Largest second difference: the size of a sudden edge. A smooth 1 kHz tone has a small one.
  const edge = (a: number, z: number) => { const [i0, i1] = span(a, z); let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, Math.abs(out[i + 1] - 2 * out[i] + out[i - 1])); return m; };
  const rms = (a: number, z: number) => { const [i0, i1] = span(a, z); let s = 0; for (let i = i0; i < i1; i++) s += out[i] * out[i]; return Math.sqrt(s / (i1 - i0)); };
  // The programme edge is taken while the song plays alone, before any mix starts.
  const steady = edge(1, 1.5);
  return { t, measureAt, timeline: Array.from({ length: LEN }, (_, i) => +rms(i, i + .5).toFixed(3)), rate: RATE, programme: rms(1, 1.5), edgeRatio: edge(measureAt - .005, measureAt + .04) / steady, after: rms(measureAt + .5, measureAt + .6) };
};
(window as any).ready = true;
