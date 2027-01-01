/** Drives the real player in real time through the awkward moments: pause, seek, a phone call, a bad file. Each case must leave it able to mix again. */
import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import { planTransition } from '../../src/audio/transitionEngine';
import type { Playlist, Track } from '../../src/types/dj';
import { prepare, track } from './judge';
import { LIBRARY, SR, synth } from './songs';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, ms: number) => {
  for (const end = performance.now() + ms; performance.now() < end; await wait(50)) if (ok()) return true;
  return ok();
};

export async function lifecycle(only?: string[]) {
  prepare();
  const pcm = [0, 1, 2].map((i) => synth(LIBRARY[i]).mix);
  const songs: Track[] = [0, 1, 2].map((i) => track('s' + i));
  const missing: Track = { ...songs[1], id: 'gone', title: 'Missing file' };
  const playlist = { id: 'lab', name: 'lab', description: '', trackIds: [], orderMode: 'arc', mixPersona: 'adaptive', wildness: 'club', lengthMode: 'auto', mixBars: 'auto',
    fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false }, transitionOverrides: {}, createdAt: 1 } as Playlist;
  const plan = (a: Track, b: Track) => planTransition(a, b, playlist, [], { techniques: ['bass_swap'], bars: 2, cueShift: 0, inShift: 0 });

  async function player(queue: Track[] = songs) {
    let advanced = 0;
    let engine: any;
    engine = new DjAudioEngine({
      onSnapshot: () => undefined,
      onTrackAdvanced: () => { advanced++; },
      onTrackWaveformReady: () => undefined,
      onTrackAnalyzed: () => undefined,
      getNextTransitionPlan: (cur: Track) => {
        const rest = queue.filter((t) => t.id !== cur.id && !engine.isUnplayable?.(t.id));
        const next = rest.find((t) => queue.indexOf(t) > queue.findIndex((q) => q.id === cur.id)) ?? rest[0];
        return next ? { nextTrack: next, plan: plan(cur, next) } : null;
      },
    });
    engine.ensureContext();
    await engine.ctx.resume();
    songs.forEach((t, i) => {
      const b = engine.ctx.createBuffer(1, pcm[i].length, SR);
      b.copyToChannel(pcm[i], 0);
      engine.bufferCache.set(t.id, b);
    });
    await engine.playTrack(songs[0], 40);
    await wait(300);
    return { engine, advanced: () => advanced, active: () => engine.getActiveDeck(), now: () => engine.getSnapshot() };
  }
  type P = Awaited<ReturnType<typeof player>>;
  /** After any mishap: a mix asked for now must start, finish, and hand over */
  const stillMixes = async (p: P) => {
    if (!p.now().isPlaying) return 'not playing';
    const before = p.active().track.id;
    void p.engine.mixNowWith();
    if (!(await until(() => p.now().isTransitioning, 4000))) return 'a later mix never starts';
    if (!(await until(() => !p.now().isTransitioning, 20000))) return 'a later mix never ends';
    return p.active().track.id !== before && p.active().isPlaying ? '' : 'a later mix does not hand over';
  };
  const startMix = async (p: P) => { void p.engine.mixNowWith(); if (!(await until(() => p.now().isTransitioning, 5000))) throw new Error('mix did not start'); await wait(1200); };

  const cases: Record<string, () => Promise<string>> = {
    'a mix runs and hands over': async () => stillMixes(await player()),
    'pause during a mix, then play': async () => { const p = await player(); await startMix(p); p.engine.pause(); await wait(200); await p.engine.togglePlay(null); return stillMixes(p); },
    'seek during a mix': async () => { const p = await player(); await startMix(p); p.engine.seekActiveDeck(50); await wait(200); return stillMixes(p); },
    'pause while the next song is still loading': async () => {
      const p = await player(); const load = p.engine.ensureBuffer.bind(p.engine);
      p.engine.ensureBuffer = async (t: Track) => { await wait(600); return load(t); };
      void p.engine.mixNowWith(); await wait(100); p.engine.pause(); await wait(900); p.engine.ensureBuffer = load; await p.engine.togglePlay(null); await wait(200); return stillMixes(p);
    },
    '"Mix now" pressed while paused': async () => { const p = await player(); p.engine.pause(); await p.engine.mixNowWith(); await p.engine.togglePlay(null); await wait(200); return stillMixes(p); },
    'pause while the first song is still loading': async () => {
      const p = await player(); const load = p.engine.ensureBuffer.bind(p.engine);
      p.engine.ensureBuffer = async (t: Track) => { await wait(600); return load(t); };
      void p.engine.playTrack(songs[1], 40); await wait(100); p.engine.pause(); await wait(900);
      return p.now().initializing ? 'the player stays on "loading"' : '';
    },
    'Mix now pressed twice': async () => { const p = await player(); void p.engine.mixNowWith(); void p.engine.mixNowWith(); await until(() => p.now().isTransitioning, 4000); await until(() => !p.now().isTransitioning, 20000); return p.advanced() === 1 ? stillMixes(p) : `${p.advanced()} handovers`; },
    'loop button during a mix': async () => { const p = await player(); await startMix(p); p.engine.toggleLoop(1); await until(() => !p.now().isTransitioning, 20000); return p.active().isLooping ? 'the new song is left looping' : stillMixes(p); },
    'phone call during a mix (audio stopped, app timers running)': async () => {
      const p = await player(); await startMix(p); const ctx = p.engine.ctx; const resume = ctx.resume.bind(ctx);
      ctx.resume = async () => undefined; const from = p.active().track.id; await ctx.suspend(); await wait(18000);
      const cut = !p.now().isTransitioning; ctx.resume = resume; await resume();
      if (cut) return 'the mix is ended early, with the old song cut off';
      await until(() => !p.now().isTransitioning, 20000); return p.active().track.id !== from ? stillMixes(p) : 'no handover';
    },
    'audio suspended by the phone while playing': async () => { const p = await player(); await p.engine.ctx.suspend(); return (await until(() => p.engine.ctx.state === 'running', 3000)) ? '' : 'stays silent'; },
    'the next file cannot be read': async () => {
      const p = await player([songs[0], missing, songs[2]]); let tries = 0; const load = p.engine.ensureBuffer.bind(p.engine);
      p.engine.ensureBuffer = async (t: Track) => { if (t.id === 'gone') tries++; return load(t); };
      await wait(2500);
      if (tries > 3) return `keeps re-reading the bad file (${tries} times in 2.5 s)`;
      return stillMixes(p);
    },
    'an audio error while a mix is being set up': async () => {
      const p = await player(); const real = p.engine.startDeckPlayback.bind(p.engine); let once = true;
      p.engine.startDeckPlayback = (...a: unknown[]) => { if (once) { once = false; throw new Error('simulated'); } return real(...a); };
      await p.engine.mixNowWith().catch(() => undefined); await wait(300);
      return p.now().isTransitioning ? 'the player is stuck "mixing"' : stillMixes(p);
    },
  };

  const rows: { name: string; fault: string }[] = [];
  await Promise.all(Object.entries(cases).filter(([n]) => !only || only.includes(n)).map(async ([name, run]) => {
    try { rows.push({ name, fault: await run() }); } catch (err) { rows.push({ name, fault: 'error: ' + String(err).slice(0, 120) }); }
  }));
  return rows.sort((a, b) => Object.keys(cases).indexOf(a.name) - Object.keys(cases).indexOf(b.name));
}
