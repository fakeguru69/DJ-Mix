/** The real player, in real time, through awkward moments. After each it must still be able to mix. */
import type { Track } from '../src/types/dj';
import { adapter, CannotRun } from './adapter';
import { plan, song, type Row } from './common';
import { SR } from './songs';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, ms: number) => {
  for (const end = performance.now() + ms; performance.now() < end; await wait(50)) if (ok()) return true;
  return ok();
};

export async function awkward(only?: string[]): Promise<Row[]> {
  const songs = ['The Power', "I've Been Thinking About You", 'Finally'].map(song);
  const [one, two, three] = songs.map((s) => s.track);
  const missing: Track = { ...two, id: 'gone', title: 'Missing file' };
  let engine: any = null;

  async function player(queue: Track[] = [one, two, three]) {
    let advanced = 0;
    const skipped = new Set<string>();
    const e: any = (engine = adapter.create({
      onSnapshot: () => {}, onTrackWaveformReady: () => {}, onTrackAnalyzed: () => {},
      onTrackAdvanced: (_from: string, to: string) => { advanced++; if (to === 'gone') skipped.add(to); },
      getNextTransitionPlan: (cur: Track) => {
        const usable = queue.filter((t) => t.id !== cur.id && !skipped.has(t.id) && !adapter.saysUnreadable(e, t.id));
        const here = queue.findIndex((t) => t.id === cur.id);
        const next = usable.find((t) => queue.indexOf(t) > here) ?? usable[0];
        return next ? { nextTrack: next, plan: plan(cur, next, 'bass_swap', 2) } : null;
      },
    }));
    adapter.open(e);
    await adapter.context(e).resume();
    for (const s of songs) {
      const b = adapter.context(e).createBuffer(1, s.pcm.length, SR);
      b.copyToChannel(s.pcm as Float32Array<ArrayBuffer>, 0);
      adapter.preload(e, s.track.id, b);
    }
    await e.playTrack(one, 40);
    await wait(300);
    return { e, advanced: () => advanced, active: () => adapter.activeDeck(e), now: () => e.getSnapshot() };
  }
  type P = Awaited<ReturnType<typeof player>>;
  const stillMixes = async (p: P, tries = 1): Promise<string> => {
    if (!p.now().isPlaying) return 'not playing';
    const before = p.active().track.id;
    for (let i = 0; i < tries; i++) {
      void p.e.mixNowWith();
      if (await until(() => p.now().isTransitioning, 12000)) break;
      if (i === tries - 1) return 'a later mix never starts';
    }
    if (!(await until(() => !p.now().isTransitioning, 25000))) return 'a later mix never ends';
    return p.active().track.id !== before && p.active().isPlaying ? '' : 'a later mix does not hand over';
  };
  const startMix = async (p: P) => { void p.e.mixNowWith(); if (!(await until(() => p.now().isTransitioning, 12000))) throw new Error('the first mix did not start'); await wait(1200); };

  const cases: Record<string, () => Promise<string>> = {
    'a mix runs and hands over': async () => stillMixes(await player()),
    'pause during a mix, then play': async () => { const p = await player(); await startMix(p); p.e.pause(); await wait(200); await p.e.togglePlay(null); return stillMixes(p); },
    'seek during a mix': async () => { const p = await player(); await startMix(p); p.e.seekActiveDeck(50); await wait(200); return stillMixes(p); },
    'pause while the next song is loading': async () => {
      const p = await player();
      const undo = adapter.wrapLoad(p.e, (load) => async (t) => { await wait(600); return load(t); });
      void p.e.mixNowWith(); await wait(100); p.e.pause(); await wait(900); undo(); await p.e.togglePlay(null); await wait(200); return stillMixes(p);
    },
    '"Mix now" while paused': async () => { const p = await player(); p.e.pause(); await p.e.mixNowWith(); await p.e.togglePlay(null); await wait(200); return stillMixes(p); },
    'pause while the first song is loading': async () => {
      const p = await player();
      adapter.wrapLoad(p.e, (load) => async (t) => { await wait(600); return load(t); });
      void p.e.playTrack(two, 40); await wait(100); p.e.pause(); await wait(900);
      return p.now().initializing ? 'the player stays on "loading"' : '';
    },
    '"Mix now" pressed twice': async () => { const p = await player(); void p.e.mixNowWith(); void p.e.mixNowWith(); await until(() => p.now().isTransitioning, 12000); await until(() => !p.now().isTransitioning, 25000); return p.advanced() === 1 ? stillMixes(p) : `${p.advanced()} handovers`; },
    'loop button during a mix': async () => { const p = await player(); await startMix(p); p.e.toggleLoop(1); await until(() => !p.now().isTransitioning, 25000); return adapter.isLooping(p.active()) ? 'the next song is left looping' : stillMixes(p); },
    'phone call during a mix (audio stopped, app timers running)': async () => {
      const p = await player(); await startMix(p); const ctx = adapter.context(p.e); const resume = ctx.resume.bind(ctx);
      ctx.resume = async () => undefined; const from = p.active().track.id; await ctx.suspend(); await wait(18000);
      const cut = !p.now().isTransitioning; ctx.resume = resume; await resume();
      if (cut) return 'the mix is ended early, with the old song cut off';
      await until(() => !p.now().isTransitioning, 25000); return p.active().track.id !== from ? stillMixes(p) : 'no handover';
    },
    'audio suspended by the phone while playing': async () => { const p = await player(); await adapter.context(p.e).suspend(); return (await until(() => adapter.context(p.e).state === 'running', 3000)) ? '' : 'stays silent'; },
    'the next song file cannot be read': async () => {
      const p = await player([one, missing, three]); let tries = 0;
      adapter.wrapLoad(p.e, (load) => async (t) => { if (t.id === 'gone') tries++; return load(t); });
      await wait(2500);
      if (tries > 3) return `keeps re-reading the bad file (${tries} times in 2.5 s)`;
      return stillMixes(p, 2);
    },
    'an audio error while a mix is being set up': async () => {
      const p = await player(); adapter.failNextStart(p.e);
      await p.e.mixNowWith().catch(() => undefined); await wait(300);
      return p.now().isTransitioning ? 'the player is stuck "mixing"' : stillMixes(p);
    },
  };

  const rows: Row[] = [];
  // one at a time: run together they slow each other down and timing faults appear that are not real
  for (const [name, run] of Object.entries(cases)) {
    if (only && !only.includes(name)) continue;
    try {
      const fault = await run();
      rows.push({ name, result: fault ? 'fail' : 'pass', detail: fault });
    } catch (err) {
      rows.push({ name, result: err instanceof CannotRun ? 'cannot run' : 'fail', detail: String(err).slice(0, 160) });
    }
    try { engine?.dispose(); } catch { /* a broken engine must not stop the next case */ }
  }
  return rows;
}
