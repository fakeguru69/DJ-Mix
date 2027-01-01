import { adapter } from '../shared-tests/adapter';
import { offline, plan, song } from '../shared-tests/common';
import type { Track, TransitionTechnique } from '../src/types/dj';
const SR = 22050;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cbs = (extra: any = {}) => ({ onSnapshot: () => {}, onTrackAdvanced: () => {}, onTrackWaveformReady: () => {}, onTrackAnalyzed: () => {}, getNextTransitionPlan: () => null, ...extra });
const rmsAt = (a: Float32Array, t: number, w = 0.2) => { let s = 0, n = 0; for (let i = Math.floor(t * SR); i < Math.min(a.length, (t + w) * SR); i++) { s += a[i] * a[i]; n++; } return Math.sqrt(s / Math.max(1, n)); };
const db = (x: number) => +(20 * Math.log10(Math.max(1e-6, x))).toFixed(1);

/** Outgoing song is a steady tone, incoming is silence: the output is what happens to the old song alone */
export async function outgoing(move: TransitionTechnique, hz: number) {
  const A = song('Cant Touch This'), B = song('Mortal Kombat');
  const p = plan(A.track, B.track, move);
  const bar = 240 / A.track.bpm;
  const from = Math.max(0, p.mixOutSec - 4 * bar);
  const seconds = p.mixOutSec - from + (Math.max(p.bars, 4) + 4) * bar;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const e = offline(ctx, () => { const x = adapter.create(cbs()); adapter.open(x); return x; });
  e.startLoopTicker = () => {};
  for (const [s, amp] of [[A, 0.4], [B, 0]] as const) {
    const b = ctx.createBuffer(1, s.pcm.length, SR);
    b.copyToChannel(Float32Array.from({ length: s.pcm.length }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR)), 0);
    adapter.preload(e, s.track.id, b);
  }
  await e.playTrack(A.track, from);
  await e.executeTransition(B.track, p, p.mixOutSec);
  const start = e.transitionStartCtx, dur = e.transitionDurSec;
  const out = (await ctx.startRendering()).getChannelData(0).slice();
  const ref = rmsAt(out, 0.3, 0.3);
  return { move, ran: e.activeTransition ?? '', start: +start.toFixed(2), dur: +dur.toFixed(2),
    beforeStart: [start - 1.5, start - 0.9, start - 0.45, start - 0.22].map((t) => db(rmsAt(out, Math.max(0, t)) / ref)),
    eighths: Array.from({ length: 9 }, (_, i) => db(rmsAt(out, start + (dur * i) / 8) / ref)) };
}

const ramp = (ctx: BaseAudioContext, seconds: number, hz = 220) => {
  const b = ctx.createBuffer(1, Math.ceil(seconds * SR), SR);
  b.copyToChannel(Float32Array.from({ length: b.length }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hz * i) / SR)), 0);
  return b;
};
const T = (id: string, dur: number): Track => ({ ...song('The Power').track, id, title: id, duration: dur, bpm: 120, gridOffsetSec: 0, cueInSec: 0, mixOutSec: dur - 20 } as Track);

async function live(queue: Track[], secs: Record<string, number>, next?: (cur: Track, e: any) => any) {
  const log: string[] = [];
  const e: any = adapter.create(cbs({
    onTrackAdvanced: (a: string, b: string) => log.push(`advanced ${a}>${b}`),
    getNextTransitionPlan: (cur: Track) => next?.(cur, e) ?? null,
  }));
  adapter.open(e);
  await adapter.context(e).resume();
  for (const t of queue) if (secs[t.id]) adapter.preload(e, t.id, ramp(adapter.context(e), secs[t.id]));
  return { e, log };
}

/** The outgoing file ends shortly after the blend: 'tail' = seconds of file left after the planned mix point */
export async function endOfFile(move: TransitionTechnique, tail: number) {
  const a = T('a', 40), b = T('b', 60);
  const pl = { ...plan(a, b, move), mixOutSec: 40 - tail, mixInSec: 0, bars: 4 as const, syncRate: 1 };
  const { e, log } = await live([a, b], { a: 40, b: 60 });
  await e.playTrack(a, Math.max(0, 40 - tail - 3));
  await e.executeTransition(b, pl, 40 - tail);
  const dur = e.transitionDurSec;
  await wait((3 + dur + 2.5) * 1000);
  const s = e.getSnapshot();
  const r = { move, tail, blendSec: +dur.toFixed(2), isPlaying: s.isPlaying, isTransitioning: s.isTransitioning, activeDeckPlaying: adapter.activeDeck(e).isPlaying, activeSong: adapter.activeDeck(e).track.id, log };
  e.dispose();
  return r;
}

export async function unreadableNext() {
  const a = T('a', 14), bad = T('bad', 30);
  let loads = 0;
  const { e, log } = await live([a], { a: 14 }, () => ({ nextTrack: bad, plan: { ...plan(a, bad, 'bass_swap'), mixOutSec: 9, bars: 2, syncRate: 1 } }));
  adapter.wrapLoad(e, (load) => async (t) => { if (t.id === 'bad') loads++; return load(t); });
  await e.playTrack(a, 8);
  await wait(9000);
  const s = e.getSnapshot();
  const r = { loadAttemptsIn9s: loads, isPlaying: s.isPlaying, log, banner: s.lastMoveBanner };
  e.dispose();
  return r;
}

export async function pauseDuringFirstLoad() {
  const a = T('a', 30), b = T('b', 30);
  const { e } = await live([a, b], { a: 30, b: 30 });
  adapter.wrapLoad(e, (load) => async (t) => { await wait(500); return load(t); });
  void e.playTrack(a); await wait(100); e.pause(); await wait(900);
  const r = { initializing: e.getSnapshot().initializing };
  e.dispose();
  return r;
}

/** The user taps another song while the current one is inside the mix window */
export async function pickSongNearMix() {
  const a = T('a', 60), b = T('b', 60), c = T('c', 60);
  const { e, log } = await live([a, b, c], { a: 60, b: 60, c: 60 }, (cur) => cur.id === 'a' ? { nextTrack: b, plan: { ...plan(a, b, 'bass_swap'), mixOutSec: 40, mixInSec: 0, bars: 4, syncRate: 1 } } : null);
  await e.playTrack(a, 0);
  adapter.activeDeck(e).heardFromSec = -100;
  adapter.activeDeck(e).startOffset = 35.5; // inside the 3 s look-ahead soon
  adapter.wrapLoad(e, (load) => async (t) => { if (t.id === 'c') await wait(2500); return load(t); });
  await wait(600);
  void e.playTrack(c);
  await wait(6000);
  const s = e.getSnapshot();
  const r = { log, isTransitioning: s.isTransitioning, activeSong: adapter.activeDeck(e).track.id, otherSounding: adapter.decks(e).filter((d: any) => d.isPlaying).map((d: any) => d.track.id), loopPlayers: e.loopSources.length };
  e.dispose();
  return r;
}

/** RMS of the master output, sampled live */
function meter(e: any) {
  const an = adapter.context(e).createAnalyser(); an.fftSize = 2048; e.masterGain.connect(an);
  const d = new Float32Array(2048);
  return () => { an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); };
}
export async function soundAfterPause() {
  const a = T('a', 60);
  const { e } = await live([a], { a: 60 });
  await e.playTrack(a, 0); const m = meter(e); await wait(600);
  const full = m();
  await e.triggerLiveFxPad('echo_freeze'); await wait(600); e.pause();
  const after: number[] = [];
  for (const ms of [500, 1000, 2000, 3000]) { await wait(ms - (after.length ? [500, 1000, 2000, 3000][after.length - 1] : 0)); after.push(db(m() / full)); }
  const feedbackLeft = e.delayFeedback.gain.value;
  e.dispose();
  return { dBafterPauseAt_0_5_1_2_3s: after, feedbackLeft: +feedbackLeft.toFixed(2) };
}
export async function slipRollTwice() {
  const a = T('a', 60);
  const { e } = await live([a], { a: 60 });
  await e.playTrack(a, 0); const m = meter(e); await wait(600);
  const full = m(); let once = 0, twice = 0;
  await e.triggerLiveFxPad('slip_roll');
  for (let i = 0; i < 12; i++) { await wait(50); once = Math.max(once, m()); }
  await wait(1200);
  await e.triggerLiveFxPad('slip_roll'); await wait(150); await e.triggerLiveFxPad('fakeout_cut'); 
  await wait(200); twice = 0; for (let i = 0; i < 6; i++) { await wait(40); twice = Math.max(twice, m()); }
  e.dispose();
  return { slipRollAlone_dB: db(once / full), slipRollThenFakeout_duringCut_dB: db(twice / full) };
}
export async function wakeLock() {
  let requests = 0; const locks: any[] = [];
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { requests++; const l = { released: false, release: async () => {} }; locks.push(l); return l; } } });
  const a = T('a', 60);
  const { e } = await live([a], { a: 60 });
  await e.playTrack(a, 0); await wait(300);
  // what a phone does when the app is left: drops the lock, page hidden, then visible again
  locks.forEach((l) => (l.released = true));
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange')); await wait(1500);
  e.dispose();
  return { wakeLockRequests: requests };
}
export async function noHold() {
  const saved = AudioParam.prototype.cancelAndHoldAtTime;
  delete (AudioParam.prototype as any).cancelAndHoldAtTime;
  const a = T('a', 60), b = T('b', 60);
  const { e } = await live([a, b], { a: 60, b: 60 });
  await e.playTrack(a, 0); await wait(200);
  let error = '';
  await e.executeTransition(b, { ...plan(a, b, 'filter_blend'), mixOutSec: 10, mixInSec: 0, bars: 2, syncRate: 1 }).catch((x: Error) => (error = x.message));
  await wait(9000);
  const r = { error: error.slice(0, 80), stillTransitioningAfter9s: e.getSnapshot().isTransitioning };
  AudioParam.prototype.cancelAndHoldAtTime = saved; e.dispose();
  return r;
}

/** Real time, as the app does it: play 2 s, then ask for a mix 3 s ahead. Old song = tone, new = silence. dB against the level just before asking. */
export async function realtime(move: TransitionTechnique) {
  const a = T('a', 60), b = T('b', 60);
  const { e } = await live([a], { a: 60 });
  const ctx = adapter.context(e);
  adapter.preload(e, 'b', ctx.createBuffer(1, 60 * SR, SR));
  e.callbacks.getNextTransitionPlan = () => null;
  await e.playTrack(a, 0);
  const src = adapter.decks(e)[0].source; void src;
  // replace the tone with 1000 Hz so that it passes the mid range
  const d = adapter.activeDeck(e).buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = 0.3 * Math.sin((2 * Math.PI * 1000 * i) / SR);
  await e.playTrack(a, 0);
  const m = meter(e);
  await wait(2000);
  const ref = m();
  const t0 = ctx.currentTime;
  await e.executeTransition(b, { ...plan(a, b, move), mixOutSec: 5, mixInSec: 0, bars: 4, syncRate: 1 }, 5);
  const start = e.transitionStartCtx, dur = e.transitionDurSec;
  const seen: [number, number][] = [];
  while (ctx.currentTime < start + dur) { seen.push([+(ctx.currentTime - start).toFixed(1), db(m() / ref)]); await wait(250); }
  e.dispose();
  const at = (t: number) => seen.reduce((x, y) => (Math.abs(y[0] - t) < Math.abs(x[0] - t) ? y : x))[1];
  return { move, askedSecBeforeStart: +(start - t0).toFixed(1), mixSec: +dur.toFixed(1), dB_before: [at(-2), at(-1), at(-0.3)], dB_quarter_half_3quarter: [at(dur / 4), at(dur / 2 - 0.3), at((3 * dur) / 4)] };
}
