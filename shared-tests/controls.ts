/** Each control and effect, driven on the engine's own audio graph with test tones. */
import { ANALYSIS_VERSION } from '../src/audio/audioAnalyzer';
import { keyLockedCopy } from '../src/audio/keyLock';
import { adapter, CannotRun } from './adapter';
import { offline, type Row } from './common';

const SR = 44100;
const db = (x: number) => Math.round(20 * Math.log10(Math.max(1e-6, x)));
const rms = (a: Float32Array, t0: number, t1: number) => {
  let s = 0, n = 0;
  for (let i = Math.floor(t0 * SR); i < Math.min(a.length, t1 * SR); i++) { s += a[i] * a[i]; n++; }
  return Math.sqrt(s / Math.max(1, n));
};
const tone = (ctx: BaseAudioContext, hz: number, seconds: number, amp: number) => {
  const b = ctx.createBuffer(1, Math.ceil(seconds * SR), SR);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin((2 * Math.PI * hz * i) / SR);
  return b;
};
const quiet = { onSnapshot: () => {}, getNextTransitionPlan: () => null, onTrackAdvanced: () => {}, onTrackWaveformReady: () => {}, onTrackAnalyzed: () => {} };

function bench(seconds: number, limiter: boolean) {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  // take the limiter out when measuring one control on its own
  if (!limiter) ctx.createDynamicsCompressor = () => {
    const g = ctx.createGain() as unknown as Record<string, unknown>;
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) g[k] = { value: 0 };
    return g as unknown as DynamicsCompressorNode;
  };
  const resume = OfflineAudioContext.prototype.resume.bind(ctx);
  const engine = offline(ctx, () => { const e = adapter.create(quiet); adapter.open(e); return e; });
  return { ctx, engine, resume };
}
const feed = (ctx: BaseAudioContext, deck: any, buffer: AudioBuffer) => {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  for (const node of adapter.deckInputs(deck)) src.connect(node);
  src.start(0);
};

/** Level of a tone through one deck, before any control is touched = 0 dB */
async function level(hz: number, set: (deck: any) => void) {
  const through = async (apply: (deck: any) => void) => {
    const { ctx, engine } = bench(1, false);
    const deck = adapter.decks(engine)[0];
    apply(deck);
    feed(ctx, deck, tone(ctx, hz, 1, 0.3));
    return rms((await ctx.startRendering()).getChannelData(0), 0.5, 1);
  };
  return db((await through(set)) / (await through(() => {})));
}

/** A short burst into the echo or reverb, then the level of each following half second against the burst */
async function tail(which: 'echo' | 'reverb', hz: number) {
  const beat = 0.5;
  const { ctx, engine } = bench(beat * 8, false);
  const deck = adapter.decks(engine)[0];
  if (which === 'echo') adapter.openEcho(engine, deck, beat, 0.65);
  else adapter.openReverb(engine, deck);
  feed(ctx, deck, tone(ctx, hz, beat / 2, 0.3));
  const out = (await ctx.startRendering()).getChannelData(0);
  const dry = rms(out, 0.01, beat / 2);
  return Array.from({ length: 5 }, (_, k) => db(rms(out, (k + 1) * beat, (k + 2) * beat) / dry));
}

/** A "song" whose sample value says where in the song it is, so the true position can be read off the output */
async function ruler(act: (engine: any) => void) {
  const { ctx, engine, resume } = bench(12, false);
  const buffer = ctx.createBuffer(1, SR * 30, SR);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = i / SR / 40;
  const track = { id: 'ruler', title: 'ruler', bpm: 120, gridOffsetSec: 0, analysisVersion: ANALYSIS_VERSION, gainTrim: 1, duration: 30, cueInSec: 0 };
  engine.startLoopTicker = () => {};
  adapter.preload(engine, 'ruler', buffer);
  await engine.playTrack(track, 0);
  let believed = 0;
  void ctx.suspend(3.3).then(() => { act(engine); void resume(); });
  void ctx.suspend(10).then(() => { believed = engine.getSnapshot()[engine.getSnapshot().activeDeck === 'A' ? 'deckA' : 'deckB'].positionSec; void resume(); });
  const out = (await ctx.startRendering()).getChannelData(0);
  // the output is scaled by the engine's headroom: read that from the moment before anything is pressed
  const scale = out[SR * 3] / (3 / 40);
  const deck = adapter.activeDeck(engine);
  return { believed, actual: (out[SR * 10] / scale) * 40, loopStart: deck.source?.loop ? deck.source.loopStart : null };
}

export async function controls(): Promise<Row[]> {
  const rows: Row[] = [];
  const check = async (name: string, limit: string, run: () => Promise<[boolean, string]>) => {
    try {
      const [ok, detail] = await run();
      rows.push({ name, result: ok ? 'pass' : 'fail', detail, limit });
    } catch (err) {
      rows.push({ name, result: err instanceof CannotRun ? 'cannot run' : 'fail', detail: String(err).slice(0, 160), limit });
    }
  };
  await check('a deck with nothing touched is flat', 'within 1 dB at 50, 300, 1000, 8000 Hz', async () => {
    const got = await Promise.all([50, 300, 1000, 8000].map(async (hz) => {
      const { ctx, engine } = bench(1, false);
      feed(ctx, adapter.decks(engine)[0], tone(ctx, hz, 1, 0.3));
      return rms((await ctx.startRendering()).getChannelData(0), 0.5, 1);
    }));
    const ref = got[2], v = got.map((x) => db(x / ref));
    return [v.every((x) => Math.abs(x) <= 1), v.join(', ') + ' dB'];
  });
  const knob = (name: string, control: 'bass' | 'mid' | 'high', value: number, hz: number, need: number) =>
    check(name, `${need} dB or lower at ${hz} Hz`, async () => {
      const v = await level(hz, (deck) => { adapter.control(deck, control).gain.value = value; });
      return [v <= need, `${v} dB`];
    });
  await knob('bass control removes bass', 'bass', 0.005, 50, -20);
  await knob('mid control cuts the middle', 'mid', -26, 1000, -20);
  await knob('mid control cuts the lower middle', 'mid', -26, 300, -8);
  await knob('high control cuts the top', 'high', -26, 8000, -15);
  await check('echo is still heard on the 4th beat', '-20 dB or louder', async () => { const v = await tail('echo', 1000); return [v[3] >= -20, v.join(', ') + ' dB']; });
  await check('reverb is still heard after 1.5 seconds', '-24 dB or louder (partly taste)', async () => { const v = await tail('reverb', 1000); return [v[2] >= -24, v.join(', ') + ' dB']; });
  await check('manual brake leaves the position right', 'within 0.1 s', async () => {
    const r = await ruler((e) => void e.triggerLiveFxPad('vinyl_brake_hold'));
    return [Math.abs(r.believed - r.actual) <= 0.1, `app believes ${r.believed.toFixed(2)} s, true ${r.actual.toFixed(2)} s`];
  });
  await check('manual loop starts on a beat', 'within 0.02 s of a beat', async () => {
    const r = await ruler((e) => e.toggleLoop(1));
    if (r.loopStart === null) throw new CannotRun('this test reads the loop from the playing source, and found none');
    const off = Math.abs(r.loopStart * 2 - Math.round(r.loopStart * 2)) / 2;
    return [off <= 0.02, `loop starts at ${r.loopStart.toFixed(2)} s (beats every 0.5 s)`];
  });
  await check('two loud songs together do not distort', 'peak below 1.0', async () => {
    const { ctx, engine } = bench(2, true);
    adapter.decks(engine).forEach((deck, i) => { adapter.control(deck, 'filter'); deck.nodes.gain.gain.value = 1; feed(ctx, deck, tone(ctx, i ? 1000 : 100, 2, 0.95)); });
    const out = (await ctx.startRendering()).getChannelData(0);
    let p = 0;
    for (let i = SR / 2; i < out.length; i++) p = Math.max(p, Math.abs(out[i]));
    return [p < 1, p.toFixed(3)];
  });
  await check('key lock keeps the note', '440 Hz within 3 Hz when played 6% faster', async () => {
    const ctx = new OfflineAudioContext(1, SR, SR);
    const copy = await keyLockedCopy(ctx, tone(ctx, 440, 20, 0.5), { entrySec: 4, rate: 1.06, holdSec: 6, glideSec: 4 });
    const play = new OfflineAudioContext(1, SR * 5, SR);
    const src = play.createBufferSource();
    src.buffer = copy;
    src.playbackRate.value = 1.06;
    src.connect(play.destination);
    src.start(0, 4);
    const out = (await play.startRendering()).getChannelData(0);
    let n = 0;
    for (let i = SR; i < 4 * SR; i++) if (out[i - 1] < 0 && out[i] >= 0) n++;
    return [Math.abs(n / 3 - 440) <= 3, `${(n / 3).toFixed(1)} Hz`];
  });
  return rows;
}
