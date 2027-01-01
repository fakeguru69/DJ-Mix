/** Whole mixes rendered through the engine, master chain included, and measured as sound. */
import type { TransitionTechnique } from '../src/types/dj';
import { adapter, CannotRun } from './adapter';
import { offline, plan, song, type Row } from './common';
import { SR } from './songs';

const PAIRS = [['Cant Touch This', 'Mortal Kombat'], ['Be My Lover', 'Scatman'], ['Sweat', 'Show Me Love']];
const MOVES: TransitionTechnique[] = ['bass_swap', 'filter_blend', 'echo_out'];

/** tone: the songs' sound is replaced by a smooth low note (analysis unchanged), so that any
 *  sharp step in the output was made by the engine and not by a drum hit */
async function render(a: string, b: string, move: TransitionTechnique, tone = false) {
  const A = song(a), B = song(b), p = plan(A.track, B.track, move);
  const bar = 240 / A.track.bpm;
  const from = Math.max(0, p.mixOutSec - 6 * bar);
  const seconds = p.mixOutSec - from + (Math.max(p.bars, 4) + 8) * bar;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const engine = offline(ctx, () => { const e = adapter.create({ onSnapshot: () => {}, onTrackAdvanced: () => {}, onTrackWaveformReady: () => {}, onTrackAnalyzed: () => {}, getNextTransitionPlan: () => null }); adapter.open(e); return e; });
  engine.startLoopTicker = () => {};
  for (const s of [A, B]) {
    const buf = ctx.createBuffer(1, s.pcm.length, SR);
    buf.copyToChannel((tone ? s.pcm.map((_, i) => 0.5 * Math.sin((2 * Math.PI * (s === A ? 220 : 330) * i) / SR)) : s.pcm) as Float32Array<ArrayBuffer>, 0);
    adapter.preload(engine, s.track.id, buf);
  }
  await engine.playTrack(A.track, from);
  await engine.executeTransition(B.track, p, p.mixOutSec);
  const start = engine.transitionStartCtx as number, dur = engine.transitionDurSec as number;
  if (!Number.isFinite(start) || !dur) throw new CannotRun('the test cannot tell when the mix starts (transitionStartCtx, transitionDurSec)');
  const out = (await ctx.startRendering()).getChannelData(0).slice();
  engine.dispose();
  return { out, start, dur, bar };
}

/** The usual loudness weighting (ITU BS.1770 "K"), approximated with two filters */
async function weighted(a: Float32Array) {
  const ctx = new OfflineAudioContext(1, a.length, SR);
  const buf = ctx.createBuffer(1, a.length, SR);
  buf.copyToChannel(a as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 1500; shelf.gain.value = 4;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = -6;
  src.connect(shelf); shelf.connect(hp); hp.connect(ctx.destination); src.start();
  return (await ctx.startRendering()).getChannelData(0);
}
const loud = (a: Float32Array, t0: number, t1: number) => {
  let s = 0, n = 0;
  for (let i = Math.max(0, Math.floor(t0 * SR)); i < Math.min(a.length, t1 * SR); i++) { s += a[i] * a[i]; n++; }
  return 10 * Math.log10(Math.max(1e-12, s / Math.max(1, n)));
};
/** Peak between samples: the same sound recalculated at four times the rate */
async function truePeak(a: Float32Array) {
  const ctx = new OfflineAudioContext(1, a.length * 4, SR * 4);
  const buf = ctx.createBuffer(1, a.length, SR);
  buf.copyToChannel(a as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
  let p = 0;
  for (const v of (await ctx.startRendering()).getChannelData(0)) p = Math.max(p, Math.abs(v));
  return p;
}
const maxStep = (a: Float32Array, t0: number, t1: number) => {
  let m = 0;
  for (let i = Math.max(1, Math.floor(t0 * SR)); i < Math.min(a.length, t1 * SR); i++) m = Math.max(m, Math.abs(a[i] - a[i - 1]));
  return m;
};

/** One song alone through the engine, whole: how loud its loudest 4 bars come out */
async function alone(title: string) {
  const A = song(title);
  const ctx = new OfflineAudioContext(1, A.pcm.length, SR);
  const engine = offline(ctx, () => { const e = adapter.create({ onSnapshot: () => {}, onTrackAdvanced: () => {}, onTrackWaveformReady: () => {}, onTrackAnalyzed: () => {}, getNextTransitionPlan: () => null }); adapter.open(e); return e; });
  engine.startLoopTicker = () => {};
  const buf = ctx.createBuffer(1, A.pcm.length, SR);
  buf.copyToChannel(A.pcm as Float32Array<ArrayBuffer>, 0);
  adapter.preload(engine, A.track.id, buf);
  await engine.playTrack(A.track, 0);
  const k = await weighted((await ctx.startRendering()).getChannelData(0).slice());
  engine.dispose();
  const size = 960 / A.track.bpm;
  let best = -99;
  for (let t = 0; t + size <= A.pcm.length / SR; t += size / 4) best = Math.max(best, loud(k, t, t + size));
  return best;
}

export async function sound(): Promise<Row[]> {
  const rows: Row[] = [];
  const add = (name: string, ok: boolean, detail: string, limit: string) => rows.push({ name, result: ok ? 'pass' : 'fail', detail, limit });
  const attempt = async (name: string, run: () => Promise<void>) => {
    try { await run(); } catch (err) { rows.push({ name, result: err instanceof CannotRun ? 'cannot run' : 'fail', detail: String(err).slice(0, 160) }); }
  };
  for (const [a, b] of PAIRS) {
    await attempt(`${a} and ${b}: matched loudness`, async () => {
      const d = (await alone(b)) - (await alone(a));
      add(`${a} and ${b}: matched loudness`, Math.abs(d) <= 3, `${d >= 0 ? '+' : ''}${d.toFixed(1)} dB between their loudest parts`, 'within 3 dB');
    });
    for (const move of MOVES) {
      const id = `${move}, ${a} to ${b}`;
      await attempt(id, async () => {
        const { out, start, dur, bar } = await render(a, b, move);
        const k = await weighted(out);
        const before = loud(k, start - 4 * bar, start), after = loud(k, start + dur, start + dur + 4 * bar);
        let low = 99, high = -99;
        for (let t = start; t + bar <= start + dur + 0.01; t += bar) { low = Math.min(low, loud(k, t, t + bar)); high = Math.max(high, loud(k, t, t + bar)); }
        const bump = high - Math.max(before, after);
        add(`${id}: no bulge`, bump <= 3, `loudest bar ${bump >= 0 ? '+' : ''}${bump.toFixed(1)} dB`, 'no bar 3 dB above the louder song');
        const dip = low - Math.min(before, after);
        add(`${id}: no hole`, dip >= -6, `quietest bar ${dip >= 0 ? '+' : ''}${dip.toFixed(1)} dB`, 'no bar 6 dB below the quieter song');
        const peak = await truePeak(out);
        add(`${id}: peak`, peak < 0.97, peak.toFixed(3), 'below 0.97');
        const t = await render(a, b, move, true);
        const click = maxStep(t.out, t.start - bar, t.start + t.dur + bar);
        let at = 0;
        for (let i = Math.floor((t.start - bar) * SR); i < t.out.length; i++) if (Math.abs(t.out[i] - t.out[i - 1]) === click) { at = i / SR - t.start; break; }
        add(`${id}: no click`, click < 0.2, `largest step on a smooth note ${click.toFixed(3)}, ${at.toFixed(2)} s into a ${t.dur.toFixed(1)} s mix`, 'below 0.2 (a clean note is about 0.1)');
      });
    }
  }
  return rows;
}
