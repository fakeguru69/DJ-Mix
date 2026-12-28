/**
 * Renders a transition the way the decks play it, then scores the result.
 * A blend passes only when the incoming vocal is held until the 1 and only one kick plays.
 * The live engine uses these same levels.
 */

export interface RehearseInput {
  out: Float32Array;
  inn: Float32Array;
  sampleRate: number;
  outStart: number;
  inStart: number;
  bars: number;
  outBpm: number;
  syncRate: number;
  technique: string;
  outLevel?: number;
  inLevel?: number;
}

export interface RehearseReport {
  pass: boolean;
  vocalLeak: number;
  chestLeak: number;
  kickDouble: number;
  kickLevel: number;
  handoffGap: number;
  vocalOverlapMs: number;
  reasons: string[];
}

const RATE = 11025;
/** Bass split during a blend. High enough that a house kick is audible on a phone, low enough that a sung note stays on the vocal fader. */
export const BLEND_BASS_HZ = 140;

class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  set(kind: 'lp' | 'hp', fc: number, sr: number): void {
    const freq = Math.max(15, Math.min(fc, sr * 0.45));
    const w = (2 * Math.PI * freq) / sr;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * 0.707);
    const b0 = kind === 'lp' ? (1 - cos) / 2 : (1 + cos) / 2;
    const b1 = kind === 'lp' ? 1 - cos : -(1 + cos);
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b0 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function windowOf(data: Float32Array, fromRate: number, startSec: number, durSec: number, speed: number): Float32Array {
  const factor = Math.max(1, Math.round(fromRate / RATE));
  const from = Math.max(0, Math.floor(startSec * fromRate));
  const to = Math.min(data.length, Math.floor((startSec + durSec * speed) * fromRate) + factor);
  const out = new Float32Array(Math.max(1, Math.floor((to - from) / factor)));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    const base = from + i * factor;
    for (let k = 0; k < factor; k++) s += data[base + k] || 0;
    out[i] = s / factor;
  }
  return out;
}

function at(data: Float32Array, idx: number): number {
  const i = Math.floor(idx);
  if (i < 0 || i + 1 >= data.length) return 0;
  const f = idx - i;
  return data[i] * (1 - f) + data[i + 1] * f;
}

function sliceRms(data: Float32Array, a: number, b: number): number {
  let s = 0;
  let n = 0;
  const from = Math.max(0, a);
  const to = Math.min(data.length, b);
  for (let i = from; i < to; i += 2) {
    const y = data[i];
    s += y * y;
    n++;
  }
  return Math.sqrt(s / Math.max(1, n));
}

function bandSplit(data: Float32Array, sr: number, hp: number, lp: number): Float32Array {
  const hi = [new Biquad(), new Biquad()];
  const lo = [new Biquad(), new Biquad()];
  hi[0].set('hp', hp, sr);
  hi[1].set('hp', hp, sr);
  lo[0].set('lp', lp, sr);
  lo[1].set('lp', lp, sr);
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = lo[1].run(lo[0].run(hi[1].run(hi[0].run(data[i]))));
  return out;
}

interface Rendered {
  incoming: Float32Array;
  outgoing: Float32Array;
}

/** Incoming vocal is silent until the 1. Its kick replaces the old kick on the first beat. The old vocal leaves over the last bar, and is gone before the new vocal opens. */
function renderDecks(input: RehearseInput, out: Float32Array, inn: Float32Array): Rendered {
  const sr = RATE;
  const beat = 60 / input.outBpm;
  const bar = beat * 4;
  const hand = Math.max(bar, input.bars * bar);
  const n = Math.floor((hand + beat) * sr);
  const incoming = new Float32Array(n);
  const outgoing = new Float32Array(n);
  const outLevel = input.outLevel ?? 1;
  const inLevel = input.inLevel ?? 1;
  const cut = input.technique === 'phrase_cut';
  const thin = input.technique === 'filter_blend';
  const oBody = new Biquad();
  const oBass1 = new Biquad();
  const oBass2 = new Biquad();
  const oThin = new Biquad();
  const iBody = new Biquad();
  const iBass1 = new Biquad();
  const iBass2 = new Biquad();
  oBody.set('hp', cut ? 150 : 280, sr);
  oBass1.set('lp', BLEND_BASS_HZ, sr);
  oBass2.set('lp', BLEND_BASS_HZ, sr);
  iBody.set('hp', 150, sr);
  iBass1.set('lp', BLEND_BASS_HZ, sr);
  iBass2.set('lp', BLEND_BASS_HZ, sr);
  const out0 = input.outStart * sr;
  const in0 = input.inStart * sr;
  const swap = Math.max(beat, hand - bar);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const oGain = cut
      ? t < hand - 0.02
        ? outLevel
        : t >= hand
          ? 0
          : outLevel * (1 - (t - (hand - 0.02)) / 0.02)
      : t < swap
        ? outLevel
        : t >= hand
          ? 0
          : outLevel * (1 - (t - swap) / Math.max(0.05, hand - swap));
    const bassSwap = Math.min(1, t / beat);
    const oBassGain = cut ? oGain : outLevel * (1 - bassSwap) + 0.01 * outLevel * bassSwap;
    const iBassGain = cut ? (t >= hand ? inLevel : 0) : inLevel * (0.01 + 0.99 * bassSwap);
    const vocal = cut ? 1 : t < hand ? 0 : Math.min(1, (t - hand) / (beat * 0.25));
    const xO = at(out, out0 + i);
    const xI = at(inn, in0 + i * input.syncRate);
    let oMain = oBody.run(xO) * oGain;
    const oBass = oBass2.run(oBass1.run(xO)) * oBassGain;
    if (thin && !cut && t >= swap) {
      oThin.set('hp', 40 * Math.pow(1600 / 40, Math.min(1, (t - swap) / Math.max(0.05, hand - swap))), sr);
      oMain = oThin.run(oMain);
    }
    const iMain = iBody.run(xI) * inLevel * vocal;
    const iBass = iBass2.run(iBass1.run(xI)) * iBassGain;
    outgoing[i] = oMain + oBass;
    incoming[i] = iMain + iBass;
  }
  return { incoming, outgoing };
}

function dry(data: Float32Array, startSec: number, rate: number, level: number, n: number): Float32Array {
  const out = new Float32Array(n);
  const origin = startSec * RATE;
  for (let i = 0; i < n; i++) out[i] = at(data, origin + i * rate) * level;
  return out;
}

export function rehearseTransition(input: RehearseInput): RehearseReport {
  const beat = 60 / Math.max(40, input.outBpm);
  const bar = beat * 4;
  const hand = Math.max(bar, input.bars * bar);
  const span = hand + beat + 0.25;
  const out = windowOf(input.out, input.sampleRate, input.outStart, span, 1);
  const inn = windowOf(input.inn, input.sampleRate, input.inStart, span, Math.max(1, input.syncRate));
  const sliced = { ...input, outStart: 0, inStart: 0 };
  const decks = renderDecks(sliced, out, inn);
  const n = decks.incoming.length;
  const inDry = dry(inn, 0, input.syncRate, input.inLevel ?? 1, n);
  const outDry = dry(out, 0, 1, input.outLevel ?? 1, n);
  const preA = Math.floor(Math.max(0, (hand - Math.min(hand * 0.75, bar * 2))) * RATE);
  const preB = Math.min(n, Math.floor((hand - beat) * RATE));
  const postA = Math.floor((hand + beat * 0.3) * RATE);
  const postB = Math.min(n, Math.floor((hand + beat) * RATE));

  const inVocal = bandSplit(decks.incoming, RATE, 280, 3500);
  const inVocalDry = bandSplit(inDry, RATE, 280, 3500);
  const outVocal = bandSplit(decks.outgoing, RATE, 280, 3500);
  const outVocalDry = bandSplit(outDry, RATE, 280, 3500);
  const inChest = bandSplit(decks.incoming, RATE, 130, 260);
  const inChestDry = bandSplit(inDry, RATE, 130, 260);
  const inSub = bandSplit(decks.incoming, RATE, 45, 160);
  const inSubDry = bandSplit(inDry, RATE, 45, 160);
  const outSub = bandSplit(decks.outgoing, RATE, 45, 160);

  const vocalLeak = sliceRms(inVocal, preA, preB) / Math.max(1e-6, sliceRms(inVocalDry, preA, preB));
  const chestLeak = sliceRms(inChest, preA, preB) / Math.max(1e-6, sliceRms(inChestDry, preA, preB));
  const kickDouble = sliceRms(outSub, preA, preB) / Math.max(1e-6, sliceRms(inSub, preA, preB));
  const kickLevel = sliceRms(inSub, preA, preB) / Math.max(1e-6, sliceRms(inSubDry, preA, preB));
  const handoffGap = sliceRms(inVocal, postA, postB) / Math.max(1e-6, sliceRms(inVocalDry, postA, postB));
  const outGone = sliceRms(outVocal, postA, postB) / Math.max(1e-6, sliceRms(outVocalDry, preA, preB));

  let overlap = 0;
  const step = Math.max(1, Math.floor(RATE * 0.02));
  const outRef = Math.max(1e-6, sliceRms(outVocalDry, preA, preB));
  const inRef = Math.max(1e-6, sliceRms(inVocalDry, postA, Math.min(n, postA + Math.floor(bar * RATE))));
  const win = Math.floor(RATE * 0.04);
  for (let i = Math.max(0, Math.floor((hand - beat) * RATE)); i < Math.min(n - win, Math.floor((hand + beat) * RATE)); i += step) {
    if (sliceRms(outVocal, i, i + win) > outRef * 0.3 && sliceRms(inVocal, i, i + win) > inRef * 0.3) overlap += (step / RATE) * 1000;
  }

  const reasons: string[] = [];
  const cut = input.technique === 'phrase_cut';
  const dryKick = sliceRms(inSubDry, preA, preB);
  const dryVocalBefore = sliceRms(inVocalDry, preA, preB);
  const dryVocalAfter = sliceRms(inVocalDry, postA, postB);
  if (!cut && dryVocalBefore > 0.02 && vocalLeak > 0.15) reasons.push(`the next vocal is still audible under the blend (${vocalLeak.toFixed(2)})`);
  if (!cut && dryKick > 0.02 && kickDouble > 0.4) reasons.push(`two kicks are playing (${kickDouble.toFixed(2)})`);
  if (!cut && dryKick > 0.02 && kickLevel < 0.35) reasons.push(`the new kick never arrives (${kickLevel.toFixed(2)})`);
  // An instrumental landing is the right place to blend. Only fail when a vocal is there and the fader did not open it.
  if (!cut && dryVocalAfter > 0.02 && handoffGap < 0.35) reasons.push(`the new vocal does not arrive on the 1 (${handoffGap.toFixed(2)})`);
  if (!cut && outGone > 0.18) reasons.push(`the old vocal is still there after the 1 (${outGone.toFixed(2)})`);
  if (overlap > (cut ? 90 : 160)) reasons.push(`both vocals overlap for ${Math.round(overlap)} ms`);
  if (cut && dryVocalAfter > 0.02 && handoffGap < 0.35) reasons.push('the cut does not land the next song');
  return { pass: reasons.length === 0, vocalLeak, chestLeak, kickDouble, kickLevel, handoffGap, vocalOverlapMs: overlap, reasons };
}
