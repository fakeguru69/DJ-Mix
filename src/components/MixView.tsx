import { useEffect, useRef, useState } from 'react';
import type { DjAudioEngine } from '../audio/djAudioEngine';
import { BLEND_TECHNIQUES } from '../audio/transitionEngine';
import { TECHNIQUES } from '../data/djCatalog';
import type { Track, TransitionPlan } from '../types/dj';

interface Props {
  engine: DjAudioEngine;
  from: Track;
  to: Track;
  plan: TransitionPlan;
}

const W = 340;
const H = 190;
const ROW = 70;
const OUT_Y = 52;
const IN_Y = 138;
const EDGE_BARS = 4;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Planned volume (0..1) of each song, t in bars from the start of the mix */
function levels(plan: TransitionPlan, bars: number, t: number): [number, number] {
  const x = clamp(t / bars);
  switch (plan.technique) {
    case 'bass_swap':
      return [t < bars / 2 ? 1 : t < bars ? 2 - 2 * x : 0, t < 0 ? 0 : clamp(x / 0.4)];
    case 'filter_blend':
      return [t < bars / 2 ? 1 : t < bars ? 2 - 2 * x : 0, t < 0 ? 0 : clamp(x * 2)];
    case 'double_drop':
      return [x < 0.62 ? 1 : t < bars ? (1 - x) / 0.38 : 0, t < 0 ? 0 : clamp(x / 0.22)];
    case 'harmonic_fade':
    case 'loop_bridge':
      return [t < bars ? Math.cos((x * Math.PI) / 2) : 0, t < 0 ? 0 : Math.sin((x * Math.PI) / 2)];
    case 'echo_out':
      return [t < bars ? 1 : 0, t >= bars ? 1 : 0];
    case 'loop_tighten':
      return [t < bars / 2 ? 1 : t < bars ? 1 - 0.3 * (2 * x - 1) : 0, t < 0 ? 0 : t < bars ? clamp(x * 2) * 0.9 : 1];
    case 'intro_loop':
      return [t < bars / 2 ? 1 : t < bars ? 2 - 2 * x : 0, t < 0 ? 0 : clamp(x / 0.35)];
    case 'space_drop':
      return [t < bars ? 1 - x : 0, x < 0.5 ? 0 : clamp((x - 0.5) * 2)];
    case 'scratch_cut':
      return [t < 0 ? 1 : t < bars ? 0.14 : 0, t >= bars ? 1 : 0];
    case 'backspin':
      return [t < 0 ? 1 : t < bars ? 0.24 : 0, t >= bars ? 1 : 0];
    case 'slip_roll':
      return [t < bars ? 1 : 0, t >= bars ? 1 : 0];
    case 'loop_build':
    case 'drop_swap':
      return [t < bars ? 1 : 0, t >= bars ? 1 : 0];
    case 'fakeout_drop':
      return [t < bars - 0.375 ? 1 : 0, t >= bars ? 1 : 0];
    default:
      return [t < bars ? 1 : 0, t >= bars ? 1 : 0];
  }
}

/** Loop Build repeats the last bar before the mix, shorter each quarter */
function loopedBar(t: number, bars: number): number {
  const lengths = [1, 0.5, 0.25, 0.125];
  const i = Math.min(3, Math.floor((t / bars) * 4));
  return -1 + ((t - (i * bars) / 4) % lengths[i]);
}

export function MixView({ engine, from, to, plan }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [buffers, setBuffers] = useState<[AudioBuffer, AudioBuffer] | null>(null);

  useEffect(() => {
    let live = true;
    setBuffers(null);
    void (async () => {
      const a = await engine.ensureBuffer(from);
      const b = await engine.ensureBuffer(to);
      if (live && a && b) setBuffers([a, b]);
    })();
    return () => {
      live = false;
    };
  }, [engine, from.id, to.id]);

  // While a mix is running, show the one actually playing
  const running = engine.getRunningMix();
  const shown = running?.plan ?? plan;
  const bars = running?.bars ?? shown.bars;
  const barSec = 240 / from.bpm;
  const mixOut = running?.startPos ?? shown.mixOutSec;
  const isBlend = BLEND_TECHNIQUES.includes(shown.technique);
  const overlaps = isBlend || shown.technique === 'loop_tighten';
  const sync = overlaps ? shown.syncRate : 1;
  const enter = overlaps ? 0 : shown.technique === 'space_drop' ? bars / 2 : bars;
  const playBar = running ? running.elapsedSec / barSec : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !buffers) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const first = -EDGE_BARS;
    const total = bars + EDGE_BARS * 2;
    const xOf = (t: number) => ((t - first) / total) * W;

    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(xOf(0), 16, xOf(bars) - xOf(0), H - 16);

    // bar lines, shared by both songs
    const every = total > 24 ? 4 : 1;
    for (let b = first; b <= bars + EDGE_BARS; b += every) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(xOf(b), 16, 1, H - 16);
    }

    const peak = (buf: AudioBuffer, a: number, b: number) => {
      const data = buf.getChannelData(0);
      const i0 = Math.max(0, Math.floor(a * buf.sampleRate));
      const i1 = Math.min(data.length, Math.floor(b * buf.sampleRate));
      let max = 0;
      for (let i = i0; i < i1; i += 16) max = Math.max(max, Math.abs(data[i]));
      return max;
    };

    for (let x = 0; x < W; x += 2) {
      const t = first + (x / W) * total;
      const step = (2 / W) * total;
      const [outLevel, inLevel] = levels(shown, bars, t);

      const src =
        shown.technique === 'loop_build' && t >= 0 && t < bars
          ? loopedBar(t, bars)
          : shown.technique === 'loop_tighten' && t >= bars / 2 && t < bars
          ? loopedBar(t - bars / 2, bars / 2)
          : t;
      const a = mixOut + src * barSec;
      const hOut = peak(buffers[0], a, a + step * barSec) * ROW;
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; // the song itself
      ctx.fillRect(x, OUT_Y - hOut / 2, 1.4, hOut);
      ctx.fillStyle = '#ff5a36'; // what you hear
      ctx.fillRect(x, OUT_Y - (hOut * outLevel) / 2, 1.4, hOut * outLevel);

      if (t >= enter) {
        let into = t - enter;
        if (shown.technique === 'intro_loop' && t < bars) {
          // the opening repeats until the bass changes over, then the song plays on
          const loop = Math.max(1, Math.min(4, bars / 2));
          into = t < bars / 2 ? t % loop : loop + t - bars / 2;
        } else if (shown.technique === 'intro_loop') into = t - bars / 2 + Math.max(1, Math.min(4, bars / 2));
        const b = shown.mixInSec + into * barSec * sync;
        const hIn = peak(buffers[1], b, b + step * barSec * sync) * ROW;
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(x, IN_Y - hIn / 2, 1.4, hIn);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x, IN_Y - (hIn * inLevel) / 2, 1.4, hIn * inLevel);
      }
    }

    ctx.font = '10px sans-serif';
    const mark = (t: number, label: string, align: CanvasTextAlign) => {
      ctx.fillStyle = '#e2e8f0';
      // keep the whole label inside the picture
      const width = ctx.measureText(label).width;
      const wanted = xOf(t) - (align === 'right' ? width + 2 : align === 'center' ? width / 2 : -2);
      ctx.textAlign = 'left';
      ctx.fillText(label, Math.min(W - width, Math.max(0, wanted)), 11);
      ctx.fillRect(xOf(t), 16, 1, H - 16);
    };
    // cue-out is where song 1 starts to leave; cue-in is where song 2 is first heard
    mark(0, enter === 0 ? 'Cue-out + cue-in' : 'Cue-out', 'right');
    if (enter > 0 && enter < bars) mark(enter, 'Cue-in', 'center');
    mark(bars, enter >= bars ? 'Cue-in' : shown.technique === 'echo_out' ? 'Mix ends' : 'Takes over', 'left');
    if (bars >= 8 && ['bass_swap', 'filter_blend', 'double_drop', 'harmonic_fade', 'loop_bridge', 'intro_loop'].includes(shown.technique)) mark(bars / 2, 'Bass swaps', 'center');

    if (playBar !== null && playBar >= first && playBar <= bars + EDGE_BARS) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(xOf(playBar) - 1, 16, 2, H - 16);
    }
  }, [buffers, shown, bars, mixOut, enter, sync, barSec, playBar]);

  return (
    <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0e1118] p-3">
      <div className="flex justify-between gap-2 text-[11px] font-medium">
        <span className="truncate text-[#ff5a36]">Top: {from.title}</span>
        <span className="truncate text-[#38bdf8]">Bottom: {to.title}</span>
      </div>
      {buffers ? (
        <canvas ref={canvasRef} className="w-full" style={{ aspectRatio: `${W} / ${H}` }} aria-label="Both songs lined up through the mix" />
      ) : (
        <p className="py-6 text-center text-[11px] text-slate-400">Loading both songs…</p>
      )}
      <p className="text-[11px] text-slate-400">
        {TECHNIQUES[shown.technique].label}, {bars} {bars === 1 ? 'bar' : 'bars'}. Colour shows the planned volume; grey is
        sound turned down. Thin lines mark {bars + EDGE_BARS * 2 > 24 ? 'every 4 bars' : 'each bar'}. Filters and effects are
        not drawn.
      </p>
    </div>
  );
}
