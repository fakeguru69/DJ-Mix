import { useState } from 'react';
import { getCamelotDistance, planTransition, scorePair, setStage, STAGE_LABELS } from '../audio/transitionEngine';
import { ORDER_MODES, TECHNIQUES } from '../data/djCatalog';
import type { Playlist, Track, TransitionPlan, TransitionTechnique } from '../types/dj';
import { VERDICTS } from './common';

interface Props {
  queue: string[];
  tracks: Record<string, Track>;
  playlist: Playlist;
  currentId: string | null;
  /** The mix already planned from the current song, including this-mix-only choices */
  currentPlan: TransitionPlan | null;
  /** Moves already used, newest first */
  recentMoves: TransitionTechnique[];
}

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The mix plan: the order, the cues and the effect, scored from the real analysis */
export function PlayOrder({ queue, tracks, playlist, currentId, currentPlan, recentMoves }: Props) {
  const [open, setOpen] = useState(false);
  const list = queue.map((id) => tracks[id]).filter(Boolean);
  if (list.length < 2) return null;
  const mode = ORDER_MODES.find((m) => m.id === playlist.orderMode)?.label;

  // Walk through the set in order, so each move is planned knowing the ones before it
  const current = list.findIndex((t) => t.id === currentId);
  let history: TransitionTechnique[] = [];
  const plans = open
    ? list.map((t, i) => {
        const next = list[i + 1];
        if (!next) return null;
        if (i === current) history = recentMoves;
        const plan =
          i === current && currentPlan
            ? currentPlan
            : planTransition(t, next, playlist, history, null, setStage(queue, next.id, playlist.orderMode));
        history = [plan.technique, ...history].slice(0, 3);
        return plan;
      })
    : [];

  const scored = plans.filter((p): p is TransitionPlan => Boolean(p));
  const effects = scored.filter((p) => p.technique === 'filter_blend' || p.technique === 'loop_tighten').length;
  const cuts = scored.filter((p) => p.technique === 'phrase_cut' || p.technique === 'drop_swap').length;
  const avg = scored.length
    ? Math.round(scored.reduce((s, p, i) => s + scorePair(list[i], list[i + 1]), 0) / scored.length)
    : 0;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0e1118] p-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-xs font-semibold text-slate-100">
        <span>
          Mix plan: {mode}, {list.length} songs
        </span>
        <span className="text-[#38bdf8]">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <>
          <p className="pb-1 font-mono text-[11px] text-slate-400">
            Score {avg} · {effects} effects · {cuts} cuts
          </p>
          <ol className="space-y-1 pt-1">
            {list.map((t, i) => {
              const plan = plans[i];
              const next = list[i + 1];
              const stage = setStage(queue, t.id, playlist.orderMode);
              const from = i ? plans[i - 1]?.mixInSec ?? t.cueInSec : t.cueInSec;
              const to = plan ? plan.mixOutSec : t.duration;
              const cam = next ? getCamelotDistance(t.musicalKey, next.musicalKey) : null;
              const delta = next ? (Math.abs(next.bpm - t.bpm) / t.bpm) * 100 : 0;
              return (
                <li key={t.id}>
                  {stage && stage !== (i ? setStage(queue, list[i - 1].id, playlist.orderMode) : undefined) && (
                    <p className="pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-[#38bdf8]">{STAGE_LABELS[stage]}</p>
                  )}
                  <p className={`truncate text-sm ${t.id === currentId ? 'font-semibold text-[#ff8f75]' : 'text-slate-100'}`}>
                    {i + 1}. {t.title}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {Math.round(t.bpm)} BPM · {t.musicalKey} · plays {time(from)} to {time(to)}
                  </p>
                  {plan && next && (
                    <p className="pl-3 text-[11px] text-slate-400">
                      ↓ {TECHNIQUES[plan.technique].label} · out {time(plan.mixOutSec)} in {time(plan.mixInSec)} · Δ{delta.toFixed(1)}% {cam?.label} · {Math.round(scorePair(t, next))} ·{' '}
                      <span className={VERDICTS[plan.check.verdict].color}>{VERDICTS[plan.check.verdict].label}</span>
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}