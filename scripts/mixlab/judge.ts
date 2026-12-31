/** Runs in the browser. Renders each handover with the app's real engine and judges it from the song parts. */
import { analyzeAudioBuffer } from '../../src/audio/audioAnalyzer';
import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import { buildOrderedQueue, planTransition, setStage } from '../../src/audio/transitionEngine';
import { VOICE_STEP, VOICE_VERSION, withVoice } from '../../src/audio/voice/voiceMap';
import type { Playlist, Track } from '../../src/types/dj';
import { LIBRARY, SR, STEMS, Stem, synth, sectionAt, boundaries, barsOf, type Spec } from './songs';

const buf = (d: Float32Array) => { const b = new AudioBuffer({ length: d.length, sampleRate: SR }); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return b; };
const tracks = new Map<string, Track>();
const specs = new Map<string, Spec>(LIBRARY.map((s, i) => ['s' + i, s]));

export function prepare() {
  LIBRARY.forEach((s, i) => {
    const id = 's' + i;
    const parts = synth(s);
    const a = analyzeAudioBuffer(buf(parts.mix));
    // as in the app once a song has been listened to: a voice map, here taken from the true voice part
    const step = VOICE_STEP * SR;
    const voiceMap = Array.from({ length: Math.ceil(parts.mix.length / step) }, (_, k) => {
      const at = Math.floor(k * step), v = rms(parts.vocal, at, step);
      return v > 0.008 && v > 0.25 * rms(parts.mix, at, step) ? '1' : '0';
    }).join('');
    tracks.set(id, withVoice({
      id, title: s.title, artist: 'lab', genre: 'Dance', source: 'local', createdAt: 1, ...a,
      musicalKey: s.key, // the key is given: this lab does not test key detection
      voiceMap, voiceVersion: VOICE_VERSION,
    } as Track));
  });
  return LIBRARY.map((s, i) => {
    const t = tracks.get('s' + i)!;
    const period = 60 / s.bpm, bar = 4 * period;
    const beatErr = ((((t.gridOffsetSec ?? 0) - s.lead) % period) + period * 1.5) % period - period / 2;
    return { title: s.title, bpmErr: +(t.bpm - s.bpm).toFixed(2), beatErrMs: Math.round(beatErr * 1000), barOff: +((((((t.gridOffsetSec ?? 0) - s.lead) / bar) % 1) + 1) % 1).toFixed(2) };
  });
}

function playlist(ids: string[]): Playlist {
  return { id: 'lab', name: 'lab', description: '', trackIds: ids, orderMode: 'arc', mixPersona: 'adaptive', wildness: 'club',
    lengthMode: 'auto', mixBars: 'auto', fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false }, transitionOverrides: {}, createdAt: 1 } as Playlist;
}

/** Plays one handover through the real engine into an offline context */
export async function render(from: Track, to: Track, plan: ReturnType<typeof planTransition>, full: [AudioBuffer, AudioBuffer], use: [AudioBuffer | null, AudioBuffer | null], master: boolean, startSec: number, seconds: number, prepareLock = true) {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const silent = new AudioBuffer({ length: 1, sampleRate: SR });
  const swap = new Map<AudioBuffer, AudioBuffer>([[full[0], use[0] ?? silent], [full[1], use[1] ?? silent]]);
  const native = Object.getOwnPropertyDescriptor(AudioBufferSourceNode.prototype, 'buffer')!;
  let keyLockBuffer: AudioBuffer | null = null;
  let keyLockUsed = false;
  const make = ctx.createBufferSource.bind(ctx);
  ctx.createBufferSource = () => {
    const node = make();
    Object.defineProperty(node, 'buffer', { set: (b: AudioBuffer) => { if (b && b === keyLockBuffer) keyLockUsed = true; native.set!.call(node, b && swap.has(b) ? swap.get(b)! : b); }, get: () => native.get!.call(node) });
    return node;
  };
  if (!master) ctx.createDynamicsCompressor = () => { const g = ctx.createGain() as unknown as Record<string, unknown>; for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) g[k] = { value: 0 }; return g as unknown as DynamicsCompressorNode; };
  ctx.resume = async () => {};
  // OfflineAudioContext has no close(); the production engine's dispose() expects AudioContext.close().
  Object.defineProperty(ctx, 'close', { value: async () => {} });
  const w = window as unknown as { AudioContext: unknown };
  const real = w.AudioContext;
  w.AudioContext = function () { return ctx; };
  let banner = '';
  const engine = new DjAudioEngine({ onSnapshot: () => {}, onTrackAdvanced: () => {}, onTrackWaveformReady: () => {}, onTrackAnalyzed: () => {}, getNextTransitionPlan: () => null } as never);
  const e = engine as unknown as { cacheBuffer(id: string, b: AudioBuffer): void; getActiveDeck(): unknown; prepareKeyLock(active: unknown, track: Track, plan: ReturnType<typeof planTransition>, buffer: AudioBuffer): void; keyLocked: { trackId: string; buffer: AudioBuffer | null } | null; runningMix: { plan: { mixInSec: number; syncRate: number; technique: string }; bars: number; startPos: number } | null; transitionStartCtx: number; transitionDurSec: number; activeTransition: string };
  try {
    e.cacheBuffer(from.id, full[0]);
    e.cacheBuffer(to.id, full[1]);
    await engine.playTrack(from, startSec);
    // Mirror the app's scheduler: prepare the pitch-corrected incoming buffer before executing the handover.
    if (prepareLock && Math.abs(12 * Math.log2(plan.syncRate || 1)) >= 0.3) {
      e.prepareKeyLock(e.getActiveDeck(), to, plan, full[1]);
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        if (e.keyLocked?.trackId === to.id && e.keyLocked.buffer) { keyLockBuffer = e.keyLocked.buffer; break; }
        if (!e.keyLocked || e.keyLocked.trackId !== to.id) throw new Error(`Key-lock preparation was not retained for ${to.id}`);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      if (!keyLockBuffer) throw new Error(`Key-lock preparation timed out for ${to.id}`);
    }
    await engine.executeTransition(to, plan, plan.mixOutSec);
    const info = { start: e.transitionStartCtx, dur: e.transitionDurSec, tech: e.activeTransition, mix: e.runningMix, keyLocked: keyLockUsed, banner };
    const audio = (await ctx.startRendering()).getChannelData(0).slice();
    return { audio, info };
  } finally {
    engine.dispose();
    w.AudioContext = real;
  }
}

const rms = (a: Float32Array, from: number, len: number) => { let s = 0, n = 0; for (let i = Math.max(0, from); i < Math.min(a.length, from + len); i++) { s += a[i] * a[i]; n++; } return Math.sqrt(s / Math.max(1, n)); };
const db = (x: number) => 20 * Math.log10(Math.max(1e-6, x));
const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** Kick times in a drum stem: sharp rises below 120 Hz */
function kicks(a: Float32Array): number[] {
  const k = 1 - Math.exp((-2 * Math.PI * 120) / SR);
  let y = 0, z = 0; const hop = 110, env: number[] = [];
  for (let i = 0; i < a.length; i++) { y += k * (a[i] - y); z += k * (y - z); if (i % hop === 0) env.push(0); env[env.length - 1] = Math.max(env[env.length - 1], Math.abs(z)); }
  const top = Math.max(...env); const out: number[] = [];
  for (let i = 2; i < env.length; i++) if (env[i] > top * 0.3 && env[i - 2] < env[i] * 0.45 && (!out.length || (i * hop) / SR - out[out.length - 1] > 0.25)) out.push((i * hop) / SR);
  return out;
}

const compatible = (a: string, b: string) => {
  const x = parseInt(a, 10), y = parseInt(b, 10), d = Math.min((x - y + 12) % 12, (y - x + 12) % 12);
  return d === 0 || (d === 1 && a.slice(-1) === b.slice(-1));
  // (same number covers the relative major and minor)
};

export async function judge(order?: string[], save?: number[]) {
  const map: Record<string, Track> = {};
  tracks.forEach((t) => (map[t.id] = t));
  const ids = order ?? buildOrderedQueue([...tracks.keys()], map, 'arc');
  const pl = playlist(ids);
  const results = [];
  let fromEntry: number | undefined;
  const recent: never[] = [];
  const clips: number[][] = [];
  for (let n = 0; n < ids.length - 1; n++) {
    const from = map[ids[n]], to = map[ids[n + 1]], A = specs.get(from.id)!, B = specs.get(to.id)!;
    const sa = synth(A), sb = synth(B);
    const full: [AudioBuffer, AudioBuffer] = [buf(sa.mix), buf(sb.mix)];
    // as in the app: each song's exit is counted from where it was entered
    const plan = planTransition(from, to, pl, recent, null as never, setStage(ids, to.id, 'arc'), false, fromEntry);
    fromEntry = plan.mixInSec + (plan.technique === 'echo_out' ? 0 : (plan.bars * 240) / to.bpm);
    const lead = (6 * 240) / A.bpm;
    const startSec = Math.max(0, plan.mixOutSec - lead);
    const mixGuess = (plan.bars * 240) / A.bpm;
    const seconds = plan.mixOutSec - startSec + mixGuess + (10 * 240) / Math.min(A.bpm, B.bpm);
    const main = await render(from, to, plan, full, full, true, startSec, seconds);
    const { start, dur, tech } = main.info;
    const solo = async (deck: 0 | 1, stem: Stem) => {
      const use: [AudioBuffer | null, AudioBuffer | null] = [null, null];
      use[deck] = buf((deck ? sb : sa)[stem]);
      return (await render(from, to, plan, full, use, false, startSec, seconds, false)).audio;
    };
    const out = {} as Record<Stem, Float32Array>, inn = {} as Record<Stem, Float32Array>;
    for (const s of STEMS) { out[s] = await solo(0, s); inn[s] = await solo(1, s); }
    (recent as unknown as string[]).unshift(tech);

    const rate = main.info.mix?.plan.syncRate ?? 1;
    const inSec = main.info.mix?.plan.mixInSec ?? plan.mixInSec;
    const outPos = main.info.mix?.startPos ?? plan.mixOutSec;
    const beat = 60 / A.bpm, W = Math.round(beat * SR);
    // the handover: the 1 on which the new song takes over
    const end = tech === 'echo_out' ? start : start + (main.info.mix?.bars ?? plan.bars) * 4 * beat;
    const at = (t: number) => Math.round(t * SR);
    // each part's normal level, so "audible" means within 14 dB of how it sounds on its own
    const gainNow = (from.gainTrim ?? 1) * 0.75;
    const refA = {} as Record<Stem, number>, refB = {} as Record<Stem, number>;
    for (const s of STEMS) {
      const typical = (d: Float32Array) => { const v: number[] = []; for (let i = 0; i + SR < d.length; i += SR) { const r = rms(d, i, SR); if (r > 0.004) v.push(r); } return median(v); };
      refA[s] = typical((sa as Record<Stem, Float32Array>)[s]) * gainNow;
      refB[s] = typical((sb as Record<Stem, Float32Array>)[s]) * (to.gainTrim ?? 1) * 0.75;
    }
    const heard = (d: Float32Array, ref: number, t: number, len = W) => ref > 0 && rms(d, at(t), len) > ref * 0.2;
    let twoSingers = 0, twoBass = 0, clash = 0, together = 0;
    // A matching prepared stretch copy preserves the source key while tempo-matching.
    const semis = main.info.keyLocked ? 0 : 12 * Math.log2(rate);
    for (let t = start; t < end + beat; t += beat) {
      const va = heard(out.vocal, refA.vocal, t), vb = heard(inn.vocal, refB.vocal, t);
      const ba = heard(out.bass, refA.bass, t), bb = heard(inn.bass, refB.bass, t);
      const ta = va || ba || heard(out.music, refA.music, t), tb = vb || bb || heard(inn.music, refB.music, t);
      if (va && vb) twoSingers += beat;
      if (ba && bb) twoBass += beat;
      if (ta && tb) { together += beat; if (!compatible(A.key, B.key) || Math.abs(semis) > 0.5) clash += beat; }
    }
    // loudness: before, during, after
    const level = (t0: number, t1: number) => { const v: number[] = []; for (let t = t0; t + beat <= t1; t += beat) v.push(db(rms(main.audio, at(t), W))); return v; };
    const before = median(level(start - 4 * 4 * beat, start)), after = median(level(end + beat, end + 8 * 4 * beat));
    const inside = level(start - 2 * beat, end + 4 * beat);
    const hole = Math.max(0, Math.min(before, after) - Math.min(...inside));
    const step = after - before;
    // is there a kick all the way through, and are two kicks on top of each other in time
    const ka = kicks(out.drums), kb = kicks(inn.drums);
    const flams: number[] = [];
    for (const x of ka) { if (x < start || x > end) continue; const near = kb.reduce((m, y) => (Math.abs(y - x) < Math.abs(m) ? y - x : m), 9); if (Math.abs(near) < beat / 2) flams.push(Math.abs(near) * 1000); }
    const all = [...ka.filter((t) => heard(out.drums, refA.drums, t)), ...kb.filter((t) => heard(inn.drums, refB.drums, t))].sort((a, b) => a - b);
    let noKick = 0;
    for (let i = 1; i < all.length; i++) if (all[i] > start && all[i - 1] < end + 4 * beat) noKick = Math.max(noKick, all[i] - all[i - 1] - beat);
    const split = (p: Record<Stem, Float32Array>) => {
      const all = p.drums.map((v, i) => v + p.bass[i] + p.music[i] + p.vocal[i]);
      const low = new Float32Array(all.length), high = new Float32Array(all.length), mid = new Float32Array(all.length);
      const a = 1 - Math.exp((-2 * Math.PI * 250) / SR), b = 1 - Math.exp((-2 * Math.PI * 3000) / SR);
      let x = 0, y = 0;
      for (let i = 0; i < all.length; i++) { x += a * (all[i] - x); y += b * (all[i] - y); low[i] = x; mid[i] = y - x; high[i] = all[i] - y; }
      return [low, mid, high];
    };
    const so = split(out), si = split(inn);
    const bands = so.map((o, i) => ({ out: o, inn: si[i] }));
    let preview = 0;
    for (let t = start; t < end - beat * 4; t += beat) {
      if (bands.some((b) => rms(b.inn, at(t), W) > 0.0012 && rms(b.inn, at(t), W) > rms(b.out, at(t), W) * 0.22)) preview += beat;
    }
    // truth: phrasing, what the new song starts on, what the old song is left in
    const inBar = (inSec - B.lead) / (240 / B.bpm), outBar = (outPos - A.lead) / (240 / A.bpm);
    const span = tech === 'echo_out' ? 0 : main.info.mix?.bars ?? plan.bars;
    const offPhrase = (spec: Spec, bar: number) => Math.min(...boundaries(spec).map((b) => Math.abs(b - bar))) * 4;
    const entry = sectionAt(B, Math.round(inBar));
    const leaveBar = Math.round(outBar + span);
    const vocalCut = !!sectionAt(A, leaveBar - 1)?.vocal && !!sectionAt(A, leaveBar)?.vocal && !boundaries(A).includes(leaveBar);
    const overlapBlend = ['bass_swap', 'filter_blend', 'loop_tighten', 'harmonic_fade', 'loop_bridge'].includes(tech);

    // how much of each song is heard in each quarter of the mix: 0 dB = as loud as on its own
    const sum = (p: Record<Stem, Float32Array>) => p.drums.map((v, i) => v + p.bass[i] + p.music[i] + p.vocal[i]);
    const oAll = sum(out), iAll = sum(inn);
    const quarter = (a: Float32Array, q: number, ref: number) => Math.round(db(rms(a, at(start + (q * (end - start)) / 4), at((end - start) / 4)) / ref));
    const oRef = db(1) === 0 ? rms(sa.mix, 0, sa.mix.length) * gainNow : 1;
    const iRef = rms(sb.mix, 0, sb.mix.length) * (to.gainTrim ?? 1) * 0.75;
    const oldQ = [0, 1, 2, 3].map((q) => quarter(oAll, q, oRef));
    const newQ = [0, 1, 2, 3].map((q) => quarter(iAll, q, iRef));
    const fails: string[] = [];
    if (twoSingers > beat * 1.5) fails.push('two singers');
    if (twoBass > beat * 2.5) fails.push('two basses');
    if (clash > beat * 4.5) fails.push('clashing notes');
    if (flams.length && median(flams) > 25) fails.push('kicks not together');
    if (hole > 5) fails.push('hole');
    if (noKick > beat * 1.5) fails.push('beat drops out');
    // the two songs' usual loudness as played, and any jump heard at the change itself
    const usual = (d: Float32Array, g: number) => { const v: number[] = []; for (let i = 0; i + SR < d.length; i += SR) v.push(rms(d, i, SR)); v.sort((a, b) => a - b); return db(v[Math.floor(v.length * 0.75)] * g); };
    const levelGap = usual(sb.mix, to.gainTrim ?? 1) - usual(sa.mix, from.gainTrim ?? 1);
    if (Math.abs(levelGap) > 2 || step < -3.5 || step > 6) fails.push('loudness jump');
    if (offPhrase(A, outBar + span) > 1 || offPhrase(B, inBar + span) > 1) fails.push('off phrase');
    // a cut may land on a first word, since nothing else is playing; a blend may not start under a singer
    if (entry?.vocal && overlapBlend) fails.push('starts on a singer');
    if (!entry?.drums) fails.push('starts without a beat');
    if (vocalCut) fails.push('cuts a vocal line');
    if (Math.abs(semis) > 1.05) fails.push('pitch change over 1 semitone');
    if (overlapBlend && preview < beat * 4) fails.push('new song not heard before the swap');
    results.push({ n: n + 1, from: A.title, to: B.title, tech, bars: Math.round(span), tempo: +((B.bpm / A.bpm - 1) * 100).toFixed(1), keys: `${A.key}>${B.key}`,
      keyLocked: main.info.keyLocked, pitchSemis: +semis.toFixed(2), singers: +(twoSingers / beat).toFixed(1), basses: +(twoBass / beat).toFixed(1), clash: +(clash / beat).toFixed(1), flamMs: Math.round(median(flams)), holeDb: +hole.toFixed(1), noKickBeats: +(noKick / beat).toFixed(1), stepDb: +step.toFixed(1), levelGapDb: +levelGap.toFixed(1),
      offOut: +offPhrase(A, outBar + span).toFixed(1), offIn: +offPhrase(B, inBar + span).toFixed(1), oldQ, newQ, fails });
    if (save?.includes(n + 1)) {
      const a = main.audio.slice(at(start - 16 * beat), at(end + 16 * beat));
      const pcm = new Array<number>(a.length);
      for (let i = 0; i < a.length; i++) pcm[i] = Math.round(Math.max(-1, Math.min(1, a[i])) * 32767);
      clips.push(pcm);
    }
  }
  return { order: ids, results, clips };
}

export function vocalAccuracy() {
  let right = 0, total = 0, falseClear = 0, vocalBars = 0;
  const yes: number[] = [], no: number[] = [];
  LIBRARY.forEach((s, i) => {
    const t = tracks.get('s' + i)!, bar = 240 / s.bpm;
    for (let b = 0; b < barsOf(s); b++) {
      const k = Math.round((s.lead + b * bar - (t.gridOffsetSec ?? 0)) / bar);
      const v = t.barVocal?.[k]; if (v === undefined) continue;
      const truth = sectionAt(s, b)!.vocal > 0;
      (truth ? yes : no).push(v); total++; if ((v > 0.34) === truth) right++;
      if (truth) { vocalBars++; if (v <= 0.22) falseClear++; }
    }
  });
  return { rightPct: Math.round((100 * right) / total), singingCalledClearPct: Math.round((100 * falseClear) / vocalBars), sung: [10, 50, 90].map((q) => yes.sort((a, b) => a - b)[Math.floor((yes.length * q) / 100)]), unsung: [10, 50, 90].map((q) => no.sort((a, b) => a - b)[Math.floor((no.length * q) / 100)]) };
}
