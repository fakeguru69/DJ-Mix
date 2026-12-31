/** Bench test of the console tools: each one is driven on the real engine's nodes with test tones. */
import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import { TECHNIQUES } from '../../src/data/djCatalog';
import { planTransition } from '../../src/audio/transitionEngine';
import type { Playlist, TransitionTechnique } from '../../src/types/dj';
import { render, track } from './judge';
import { LIBRARY, SR as LAB_SR } from './songs';
import { keyLockedCopy } from '../../src/audio/keyLock';

const SR = 44100;

export async function bench() {
  const make = (seconds: number) => {
    const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
    ctx.createDynamicsCompressor = () => {
      const g = ctx.createGain() as unknown as Record<string, unknown>;
      for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) g[k] = { value: 0 };
      return g as unknown as DynamicsCompressorNode;
    };
    ctx.resume = async () => {};
    const w = window as unknown as { AudioContext: unknown };
    const real = w.AudioContext;
    w.AudioContext = function () { return ctx; };
    const engine = new DjAudioEngine({ onSnapshot: () => {}, getNextTransitionPlan: () => null } as never) as never as Record<string, any>;
    engine.ensureContext();
    w.AudioContext = real;
    return { ctx, engine };
  };
  const tone = (ctx: BaseAudioContext, hz: number, seconds: number, amp = 0.3) => {
    const b = ctx.createBuffer(1, Math.ceil(seconds * SR), SR);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin((2 * Math.PI * hz * i) / SR);
    return b;
  };
  const rms = (a: Float32Array, t0: number, t1: number) => {
    let s = 0, n = 0;
    for (let i = Math.floor(t0 * SR); i < Math.min(a.length, t1 * SR); i++) { s += a[i] * a[i]; n++; }
    return Math.sqrt(s / Math.max(1, n));
  };
  const db = (x: number) => Math.round(20 * Math.log10(Math.max(1e-6, x)));

  /** Level of one tone through the deck with the given setting, against the same tone with nothing set */
  const through = async (hz: number, set: (n: Record<string, any>) => void) => {
    const { ctx, engine } = make(1);
    const nodes = engine.deckA.nodes;
    set(nodes);
    const src = ctx.createBufferSource();
    src.buffer = tone(ctx, hz, 1);
    src.connect(nodes.input);
    src.start(0);
    const out = (await ctx.startRendering()).getChannelData(0);
    return rms(out, 0.5, 1) / (0.3 * Math.SQRT1_2 * 0.75);
  };
  const HZ = [50, 100, 150, 300, 600, 1000, 2000, 4000, 8000, 12000];
  const settings: Record<string, (n: Record<string, any>) => void> = {
    'flat (nothing set)': () => {},
    'bass knob off': (n) => (n.bass.gain.value = 0.005),
    'mid knob off': (n) => ((n.mid.gain.value = -26)),
    'high knob off': (n) => (n.high.gain.value = -26),
    'high-pass 1500': (n) => { n.filter.type = 'highpass'; n.filter.frequency.value = 1500; },
    'low-pass 500': (n) => { n.filter.type = 'lowpass'; n.filter.frequency.value = 500; },
    '"vocal" at 0.3': (n) => (n.vocal.gain.value = 0.3),
  };
  const response: Record<string, number[]> = {};
  for (const [name, set] of Object.entries(settings)) {
    response[name] = [];
    for (const hz of HZ) response[name].push(db(await through(hz, set)));
  }

  /** A short burst into the echo or reverb send, then the level of each following beat (0 = the burst itself) */
  const tail = async (which: 'delaySend' | 'reverbSend', hz: number) => {
    const beat = 0.5;
    const { ctx, engine } = make(beat * 12);
    const nodes = engine.deckA.nodes;
    if (which === 'delaySend') {
      engine.delayNode.delayTime.value = beat;
      engine.delayFeedback.gain.value = 0.65;
    }
    nodes[which].gain.value = 1;
    const src = ctx.createBufferSource();
    src.buffer = tone(ctx, hz, beat / 2);
    src.connect(nodes.input);
    src.start(0);
    const out = (await ctx.startRendering()).getChannelData(0);
    const dry = rms(out, 0.01, beat / 2);
    return Array.from({ length: 9 }, (_, k) => db(rms(out, (k + 1) * beat, (k + 2) * beat) / dry));
  };
  return {
    hz: HZ,
    response,
    echo1k: await tail('delaySend', 1000),
    echo200: await tail('delaySend', 200),
    reverb1k: await tail('reverbSend', 1000),
    reverb4k: await tail('reverbSend', 4000),
  };
}

/** When and how fast: every move played with two test tones per song (a bass tone and a mid tone),
 *  read beat by beat. 0 = that part at full, -99 = gone. Beat 0 is the first beat of the move. */
export async function trace(only?: string[]) {
  const [ai, bi] = ['Cant Touch This', 'Mortal Kombat'].map((t) => LIBRARY.findIndex((s) => s.title === t));
  const from = track('s' + ai), to = track('s' + bi);
  const HZ = { oldLow: 60, oldMid: 1000, newLow: 80, newMid: 1700 };
  const tones = (low: number, mid: number, seconds: number) => {
    const b = new AudioBuffer({ length: Math.ceil(seconds * LAB_SR), sampleRate: LAB_SR });
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = low ? 0.2 * Math.sin((2 * Math.PI * low * i) / LAB_SR) + 0.2 * Math.sin((2 * Math.PI * mid * i) / LAB_SR) : 0;
    return b;
  };
  const amp = (a: Float32Array, hz: number, t0: number, t1: number) => {
    let s = 0, c = 0, n = 0;
    for (let i = Math.max(0, Math.floor(t0 * LAB_SR)); i < Math.min(a.length, Math.floor(t1 * LAB_SR)); i++) {
      s += a[i] * Math.sin((2 * Math.PI * hz * i) / LAB_SR); c += a[i] * Math.cos((2 * Math.PI * hz * i) / LAB_SR); n++;
    }
    return n ? (2 * Math.hypot(s, c)) / n : 0;
  };
  const pl = { id: 'lab', name: 'lab', description: '', trackIds: [from.id, to.id], orderMode: 'arc', mixPersona: 'adaptive', wildness: 'club',
    lengthMode: 'auto', mixBars: 'auto', fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false }, transitionOverrides: {}, createdAt: 1 } as Playlist;
  const rows = [];
  for (const id of (only ?? Object.keys(TECHNIQUES)) as TransitionTechnique[]) {
    const plan = planTransition(from, to, pl, [], { techniques: [id], bars: 'auto', cueShift: 0, inShift: 0 });
    const barA = 240 / from.bpm, startSec = Math.max(0, plan.mixOutSec - 6 * barA);
    const seconds = plan.mixOutSec - startSec + (Math.max(plan.bars, 8) + 8) * barA;
    const A = tones(HZ.oldLow, HZ.oldMid, from.duration), B = tones(HZ.newLow, HZ.newMid, to.duration), Z = tones(0, 0, Math.max(from.duration, to.duration));
    const o = await render(from, to, plan, [A, Z], [A, Z], false, startSec, seconds);
    const n = await render(from, to, plan, [Z, B], [Z, B], false, startSec, seconds);
    const { start, dur } = o.info;
    const beat = barA / 4;
    const beats = Math.round(dur / beat);
    const rate = n.info.mix?.plan.syncRate ?? 1;
    const line = (a: Float32Array, hz: number, r = 1) => Array.from({ length: Math.min(44, beats + 4) }, (_, k) => {
      const t = start + k * beat;
      const ref = 0.2 * 0.75 * (hz === HZ.oldLow || hz === HZ.oldMid ? from.gainTrim ?? 1 : to.gainTrim ?? 1);
      return Math.max(-99, Math.round(20 * Math.log10(Math.max(1e-6, amp(a, hz * r, t + beat * 0.05, t + beat * 0.95)) / ref)));
    });
    rows.push({ id, bars: +(dur / barA).toFixed(2), planBars: plan.bars, bpm: from.bpm, rate, oldLow: line(o.audio, HZ.oldLow), oldMid: line(o.audio, HZ.oldMid), newLow: line(n.audio, HZ.newLow, rate), newMid: line(n.audio, HZ.newMid, rate) });
  }
  return rows;
}

/** The rest of the desk: manual loop and brake (does the engine still know where the song is?),
 *  the output limiter, and key lock. */
export async function desk() {
  const setup = (seconds: number, limiter: boolean) => {
    const ctx = new OfflineAudioContext(1, Math.ceil(seconds * 44100), 44100);
    if (!limiter) ctx.createDynamicsCompressor = () => {
      const g = ctx.createGain() as unknown as Record<string, unknown>;
      for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) g[k] = { value: 0 };
      return g as unknown as DynamicsCompressorNode;
    };
    const resume = ctx.resume.bind(ctx);
    ctx.resume = async () => {};
    const w = window as unknown as { AudioContext: unknown };
    const real = w.AudioContext;
    w.AudioContext = function () { return ctx; };
    const engine = new DjAudioEngine({ onSnapshot: () => {}, getNextTransitionPlan: () => null, onTrackAnalyzed: () => {}, onTrackWaveformReady: () => {} } as never) as never as Record<string, any>;
    engine.ensureContext();
    w.AudioContext = real;
    return { ctx, engine, resume };
  };
  /** A "song" whose sample value says where in the song it is, so the true position can be read off the output */
  const ruler = async (act: (engine: Record<string, any>) => void) => {
    const { ctx, engine, resume } = setup(12, false);
    const buffer = ctx.createBuffer(1, 44100 * 30, 44100);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = i / 44100 / 40;
    const t = { id: 'r', title: 'r', bpm: 120, gridOffsetSec: 0, analysisVersion: 1e9, gainTrim: 1, duration: 30 };
    const deck = engine.getActiveDeck();
    engine.startDeckPlayback(deck, buffer, t, 0, 1, false);
    engine.isPlaying = true;
    engine.startLoopTicker = () => {};
    let believed = 0;
    void ctx.suspend(3.3).then(() => { act(engine); void resume(); });
    void ctx.suspend(10).then(() => { believed = engine.getDeckPosition(deck); void resume(); });
    const out = (await ctx.startRendering()).getChannelData(0);
    const actual = (out[Math.floor(10 * 44100)] / 0.75) * 40;
    return { believed: +believed.toFixed(2), actual: +actual.toFixed(2), loopStart: deck.source?.loop ? deck.source.loopStart : null };
  };
  const brake = await ruler((e) => void e.triggerLiveFxPad('vinyl_brake_hold'));
  const loop = await ruler((e) => e.toggleLoop(1));

  /** Two loud songs on top of each other through the real limiter */
  const peak = await (async () => {
    const { ctx, engine } = setup(2, true);
    for (const [deck, hz] of [[engine.deckA, 100], [engine.deckB, 1000]] as const) {
      const b = ctx.createBuffer(1, 88200, 44100);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = 0.95 * Math.sin((2 * Math.PI * hz * i) / 44100);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(deck.nodes.input);
      deck.nodes.gain.gain.value = 1;
      src.start(0);
    }
    const out = (await ctx.startRendering()).getChannelData(0);
    let p = 0;
    for (let i = 22050; i < out.length; i++) p = Math.max(p, Math.abs(out[i]));
    return +p.toFixed(3);
  })();

  /** Key lock: a 440 Hz song played 6% faster should still sound at 440 Hz */
  const ctx = new OfflineAudioContext(1, 44100, 44100);
  const song = ctx.createBuffer(1, 44100 * 20, 44100);
  const d = song.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / 44100);
  let keyLock: unknown;
  try {
    const copy = await keyLockedCopy(ctx, song, { entrySec: 4, rate: 1.06, holdSec: 6, glideSec: 4 });
    const play = new OfflineAudioContext(1, 44100 * 5, 44100);
    const src = play.createBufferSource();
    src.buffer = copy;
    src.playbackRate.value = 1.06;
    src.connect(play.destination);
    src.start(0, 4);
    const out = (await play.startRendering()).getChannelData(0);
    let crossings = 0, sum = 0;
    for (let i = 44100; i < 4 * 44100; i++) { if (out[i - 1] < 0 && out[i] >= 0) crossings++; sum += out[i] * out[i]; }
    keyLock = { heardHz: +(crossings / 3).toFixed(1), level: +Math.sqrt(sum / (3 * 44100)).toFixed(3), sameLength: copy.length === song.length };
  } catch (err) {
    keyLock = String(err).slice(0, 200);
  }
  return { brake, loop, limiterPeak: peak, keyLock };
}
