/** Plays every move through the real engine on the same matched pair and reports what each song does. */
import { TECHNIQUES } from '../../src/data/djCatalog';
import { planTransition } from '../../src/audio/transitionEngine';
import type { Playlist, Track, TransitionTechnique } from '../../src/types/dj';
import { render, track } from './judge';
import { LIBRARY, SR, synth } from './songs';

const PARTS = 8;
const low = (a: Float32Array) => {
  const k = 1 - Math.exp((-2 * Math.PI * 150) / SR), out = new Float32Array(a.length);
  let y = 0, z = 0;
  for (let i = 0; i < a.length; i++) { y += k * (a[i] - y); z += k * (y - z); out[i] = z; }
  return out;
};
const rms = (a: Float32Array, from: number, to: number) => {
  let s = 0, n = 0;
  for (let i = Math.max(0, Math.floor(from * SR)); i < Math.min(a.length, to * SR); i++) { s += a[i] * a[i]; n++; }
  return Math.sqrt(s / Math.max(1, n));
};

export async function audit(fromTitle: string, toTitle: string, only?: string[]) {
  const [ai, bi] = [fromTitle, toTitle].map((t) => LIBRARY.findIndex((s) => s.title === t));
  const from: Track = track('s' + ai), to: Track = track('s' + bi);
  const sa = synth(LIBRARY[ai]), sb = synth(LIBRARY[bi]);
  const buf = (d: Float32Array) => { const b = new AudioBuffer({ length: d.length, sampleRate: SR }); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return b; };
  const full: [AudioBuffer, AudioBuffer] = [buf(sa.mix), buf(sb.mix)];
  const pl = { id: 'lab', name: 'lab', description: '', trackIds: [from.id, to.id], orderMode: 'arc', mixPersona: 'adaptive', wildness: 'club',
    lengthMode: 'auto', mixBars: 'auto', fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false }, transitionOverrides: {}, createdAt: 1 } as Playlist;
  const rows = [];
  for (const id of (only ?? Object.keys(TECHNIQUES)) as TransitionTechnique[]) {
    try {
      const plan = planTransition(from, to, pl, [], { techniques: [id], bars: 'auto', cueShift: 0, inShift: 0 });
      const barA = 240 / from.bpm;
      const startSec = Math.max(0, plan.mixOutSec - 6 * barA);
      const seconds = plan.mixOutSec - startSec + (Math.max(plan.bars, 8) + 8) * barA;
      const solo = async (deck: 0 | 1) => render(from, to, plan, full, deck ? [null, full[1]] : [full[0], null], false, startSec, seconds);
      const o = await solo(0), n = await solo(1);
      const { start, dur, tech } = o.info;
      const beat = barA / 4, len = dur + 2 * beat;
      const refA = rms(o.audio, start - 4 * barA, start - beat);
      const refB = rms(n.audio, start + len + beat, start + len + 4 * barA);
      const db = (a: Float32Array, ref: number, t0: number, t1: number) => Math.round(20 * Math.log10(Math.max(1e-6, rms(a, t0, t1)) / Math.max(1e-6, ref)));
      const slices = (a: Float32Array, ref: number) => Array.from({ length: PARTS }, (_, k) => db(a, ref, start + (k * len) / PARTS, start + ((k + 1) * len) / PARTS));
      // the same, against what that stretch of the song sounds like on its own: 0 = untouched, so only the move's own doing shows
      const own = (a: Float32Array, src: Float32Array, pos0: number, rate: number, gain: number) => Array.from({ length: PARTS }, (_, k) => {
        const t0 = start + (k * len) / PARTS, t1 = start + ((k + 1) * len) / PARTS;
        const full = rms(src, pos0 + (t0 - start) * rate, pos0 + (t1 - start) * rate) * gain;
        return full < 0.003 ? -99 : db(a, full, t0, t1);
      });
      const mix = o.info.mix!;
      const lo = low(o.audio), ln = low(n.audio);
      const loA = rms(lo, start - 4 * barA, start - beat), loB = rms(ln, start + len + beat, start + len + 4 * barA);
      // beat by beat, both songs together: the quietest beat and the loudest, against the song before the move
      const sum = o.audio.map((v, i) => v + n.audio[i]);
      const beats: number[] = [];
      for (let t = start; t < start + len + 2 * beat; t += beat) beats.push(db(sum, refA, t, t + beat));
      rows.push({ id, name: TECHNIQUES[id].name, says: TECHNIQUES[id].summary, played: tech, bars: +(dur / barA).toFixed(2),
        old: slices(o.audio, refA), new: slices(n.audio, refB),
        oldOwn: own(o.audio, sa.mix, mix.startPos, 1, 0.75 * (from.gainTrim ?? 1)), newOwn: own(n.audio, sb.mix, mix.plan.mixInSec, mix.plan.syncRate || 1, 0.75 * (to.gainTrim ?? 1)), oldBass: slices(lo, loA), newBass: slices(ln, loB),
        oldAfter: db(o.audio, refA, start + len, start + len + 2 * barA), quietestBeat: Math.min(...beats), loudestBeat: Math.max(...beats) });
    } catch (err) {
      rows.push({ id, error: String(err).slice(0, 200) });
    }
  }
  return rows;
}
